Shader "TraumaCraft/URP_PatientSkinCyanosis"
{
    Properties
    {
        _BaseColor ("Healthy Skin Color (#d4a387)", Color) = (0.831, 0.639, 0.529, 1.0)
        _SSSColor ("Subsurface Scatter Tint", Color) = (0.85, 0.29, 0.19, 1.0)
        _CyanosisColor ("Body Cyanosis Color (#9aa4b4)", Color) = (0.604, 0.643, 0.706, 1.0)
        _LipBaseColor ("Healthy Lip / Nail Color (#b57b70)", Color) = (0.710, 0.482, 0.439, 1.0)
        _LipCyanosisColor ("Hypoxic Lip/Nail Blue-Grey (#6f6e8a)", Color) = (0.435, 0.431, 0.541, 1.0)
        _PallorColor ("Hypovolemic Shock Pallor (#d8d2cb)", Color) = (0.847, 0.824, 0.796, 1.0)
        _CyanosisFactor ("Cyanosis Factor (SpO2 < 85%)", Range(0, 1)) = 0.0
        _PallorFactor ("Pallor Factor (BloodVolume < 4200mL)", Range(0, 1)) = 0.0
        _SweatFactor ("Diaphoresis Sweat Factor (BP<90 / HR>125)", Range(0, 1)) = 0.0
        _LipMask ("Lip & Nailbed Mask (0=Body, 1=Lips/Nails)", Range(0, 1)) = 0.0
        _SweatMask ("Sweat Zone Mask (Forehead/Sternum)", Range(0, 1)) = 1.0
        _WrapFactor ("Subsurface Wrap Factor", Range(0.0, 0.8)) = 0.36
        _BaseRoughness ("Base Matte Skin Roughness", Range(0.15, 0.9)) = 0.62
        _SweatRoughness ("Sweaty Skin Roughness", Range(0.08, 0.6)) = 0.34
    }

    SubShader
    {
        Tags
        {
            "RenderPipeline" = "UniversalPipeline"
            "RenderType" = "Opaque"
            "Queue" = "Geometry"
        }

        Pass
        {
            Name "ForwardLitSkin"
            Tags { "LightMode" = "UniversalForward" }

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile _ _ADDITIONAL_LIGHTS_VERTEX _ADDITIONAL_LIGHTS
            #pragma multi_compile_fragment _ _SHADOWS_SOFT

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionHCS : SV_POSITION;
                float3 positionWS  : TEXCOORD0;
                float3 normalWS    : TEXCOORD1;
                float3 viewDirWS   : TEXCOORD2;
                float4 shadowCoord : TEXCOORD3;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            UNITY_INSTANCING_BUFFER_START(Props)
                UNITY_DEFINE_INSTANCED_PROP(half4, _BaseColor)
                UNITY_DEFINE_INSTANCED_PROP(half4, _SSSColor)
                UNITY_DEFINE_INSTANCED_PROP(half4, _CyanosisColor)
                UNITY_DEFINE_INSTANCED_PROP(half4, _LipBaseColor)
                UNITY_DEFINE_INSTANCED_PROP(half4, _LipCyanosisColor)
                UNITY_DEFINE_INSTANCED_PROP(half4, _PallorColor)
                UNITY_DEFINE_INSTANCED_PROP(half, _CyanosisFactor)
                UNITY_DEFINE_INSTANCED_PROP(half, _PallorFactor)
                UNITY_DEFINE_INSTANCED_PROP(half, _SweatFactor)
                UNITY_DEFINE_INSTANCED_PROP(half, _LipMask)
                UNITY_DEFINE_INSTANCED_PROP(half, _SweatMask)
                UNITY_DEFINE_INSTANCED_PROP(half, _WrapFactor)
                UNITY_DEFINE_INSTANCED_PROP(half, _BaseRoughness)
                UNITY_DEFINE_INSTANCED_PROP(half, _SweatRoughness)
            UNITY_INSTANCING_BUFFER_END(Props)

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                UNITY_SETUP_INSTANCE_ID(IN);
                UNITY_TRANSFER_INSTANCE_ID(IN, OUT);

                VertexPositionInputs posInputs = GetVertexPositionInputs(IN.positionOS.xyz);
                VertexNormalInputs normInputs = GetVertexNormalInputs(IN.normalOS);

                OUT.positionHCS = posInputs.positionCS;
                OUT.positionWS = posInputs.positionWS;
                OUT.normalWS = normInputs.normalWS;
                OUT.viewDirWS = GetWorldSpaceNormalizeViewDir(posInputs.positionWS);
                OUT.shadowCoord = GetShadowCoord(posInputs);
                return OUT;
            }

            half3 EvaluateSkinLight(
                Light light,
                float3 n,
                float3 v,
                half3 albedo,
                half3 sssTint,
                half wrap,
                half roughness,
                half sweatAmt)
            {
                half rawNdotL = dot(n, light.direction);
                half ndotl = saturate(rawNdotL);
                half atten = light.distanceAttenuation * light.shadowAttenuation;

                // Pre-Integrated Wrap Diffuse + Warm Reddish-Amber Shadow Terminator
                half wrapDiffuse = saturate((rawNdotL + wrap) / (1.0h + wrap));
                half terminator = saturate(1.0h - abs(rawNdotL * 1.65h)) * wrapDiffuse;
                half3 diffuse = albedo * wrapDiffuse + sssTint * (terminator * 0.42h);

                // Dual-lobe specular: matte organic satin skin at rest + subtle clammy sweat sheen in shock
                float3 halfVec = normalize(light.direction + v);
                half ndoth = saturate(dot(n, halfVec));
                half shininess = lerp(52.0h, 10.0h, roughness);
                half specStrength = lerp(0.08h, 0.36h, sweatAmt);
                half spec = pow(ndoth, shininess) * specStrength * ndotl;

                // Subtle Fresnel rim for organic skin silhouette (no plastic gloss)
                half fresnel = pow(1.0h - saturate(dot(n, v)), 3.6h);
                half3 rimSpec = light.color * (fresnel * lerp(0.03h, 0.16h, sweatAmt) * wrapDiffuse);

                return (diffuse * light.color + light.color * spec + rimSpec) * atten;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(IN);

                half3 baseCol = UNITY_ACCESS_INSTANCED_PROP(Props, _BaseColor).rgb;
                half3 sssCol = UNITY_ACCESS_INSTANCED_PROP(Props, _SSSColor).rgb;
                half3 cyanCol = UNITY_ACCESS_INSTANCED_PROP(Props, _CyanosisColor).rgb;
                half3 lipBaseCol = UNITY_ACCESS_INSTANCED_PROP(Props, _LipBaseColor).rgb;
                half3 lipCyanCol = UNITY_ACCESS_INSTANCED_PROP(Props, _LipCyanosisColor).rgb;
                half3 pallorCol = UNITY_ACCESS_INSTANCED_PROP(Props, _PallorColor).rgb;

                half cyanosis = saturate(UNITY_ACCESS_INSTANCED_PROP(Props, _CyanosisFactor));
                half pallor = saturate(UNITY_ACCESS_INSTANCED_PROP(Props, _PallorFactor));
                half sweat = saturate(UNITY_ACCESS_INSTANCED_PROP(Props, _SweatFactor));
                half lipMask = saturate(UNITY_ACCESS_INSTANCED_PROP(Props, _LipMask));
                half sweatMask = saturate(UNITY_ACCESS_INSTANCED_PROP(Props, _SweatMask));
                half wrap = UNITY_ACCESS_INSTANCED_PROP(Props, _WrapFactor);
                half baseRough = UNITY_ACCESS_INSTANCED_PROP(Props, _BaseRoughness);
                half sweatRough = UNITY_ACCESS_INSTANCED_PROP(Props, _SweatRoughness);

                float3 n = normalize(IN.normalWS);
                float3 v = normalize(IN.viewDirWS);

                // 1. Body vs Lips/Nailbeds base albedo + Pallor + Natural Clinical Cyanosis (SpO2 < 85%)
                half lipCyanCurve = saturate(cyanosis * 1.15h);
                half3 bodyAlbedo = lerp(baseCol, pallorCol, pallor * 0.68h);
                bodyAlbedo = lerp(bodyAlbedo, cyanCol, cyanosis * 0.58h);

                half3 lipAlbedo = lerp(lipBaseCol, pallorCol * 0.85h, pallor * 0.55h);
                lipAlbedo = lerp(lipAlbedo, lipCyanCol, lipCyanCurve);

                half3 albedo = lerp(bodyAlbedo, lipAlbedo, lipMask);

                // 2. Hypovolemic shock removes subsurface red warmth
                half sssWeight = saturate(1.0h - pallor * 0.80h - cyanosis * 0.58h);
                half3 effectiveSSS = sssCol * sssWeight;

                // 3. Dynamic shock sweat / diaphoresis roughness drop (0.62 -> 0.34 on forehead/sternum)
                half effectiveSweat = sweat * sweatMask;
                half roughness = lerp(baseRough, sweatRough, effectiveSweat);

                // 4. Main Light (Overhead Surgical Lamp / Key)
                Light mainLight = GetMainLight(IN.shadowCoord);
                half3 color = EvaluateSkinLight(mainLight, n, v, albedo, effectiveSSS, wrap, roughness, effectiveSweat);

                // 5. Additional Lights (Dynamic Emergency Red Code-Blue Rim Light, etc.)
                #ifdef _ADDITIONAL_LIGHTS
                uint additionalLightsCount = GetAdditionalLightsCount();
                for (uint i = 0u; i < additionalLightsCount; ++i)
                {
                    Light addLight = GetAdditionalLight(i, IN.positionWS);
                    color += EvaluateSkinLight(addLight, n, v, albedo, effectiveSSS, wrap, roughness, effectiveSweat);
                }
                #endif

                // 6. Cool Hospital Ambient SH + Subtle Reflection Probe Specular for Sweat
                half3 ambient = SampleSH(n) * albedo * 0.62h;
                float3 reflDir = reflect(-v, n);
                half3 envSpec = GlossyEnvironmentReflection(reflDir, roughness, 1.0h);
                half fresnelEnv = pow(1.0h - saturate(dot(n, v)), 4.0h);
                color += ambient + envSpec * (lerp(0.03h, 0.24h, effectiveSweat) + fresnelEnv * 0.08h);

                return half4(color, 1.0h);
            }
            ENDHLSL
        }

        // Shadow Caster Pass so patient casts realistic soft shadows on padded table
        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode" = "ShadowCaster" }
            ZWrite On
            ZTest LEqual
            ColorMask 0

            HLSLPROGRAM
            #pragma vertex ShadowPassVertex
            #pragma fragment ShadowPassFragment
            #pragma multi_compile_instancing
            #include "Packages/com.unity.render-pipelines.universal/Shaders/LitInput.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/Shaders/ShadowCasterPass.hlsl"
            ENDHLSL
        }
    }
}
