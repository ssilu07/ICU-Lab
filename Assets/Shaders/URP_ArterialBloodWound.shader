Shader "TraumaCraft/URP_ArterialBloodWound"
{
    Properties
    {
        _BaseColor ("Deep Venous/Arterial Base (#6b050b)", Color) = (0.420, 0.020, 0.043, 1.0)
        _EdgeSSSColor ("Subsurface Arterial Edge (#a80a12)", Color) = (0.659, 0.039, 0.071, 1.0)
        _Roughness ("Wet Sheen Roughness", Range(0.02, 0.35)) = 0.08
        _PulseSpeed ("Arterial Pulse Rate", Range(0.0, 12.0)) = 2.2
        _FlowStrength ("Wet Pulse Specular Modulation", Range(0.0, 1.0)) = 0.25
    }

    SubShader
    {
        Tags
        {
            "RenderPipeline" = "UniversalPipeline"
            "RenderType" = "Opaque"
            "Queue" = "Geometry+5"
        }

        Pass
        {
            Name "ArterialBloodForward"
            Tags { "LightMode" = "UniversalForward" }

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile _ _ADDITIONAL_LIGHTS_VERTEX _ADDITIONAL_LIGHTS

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
                UNITY_DEFINE_INSTANCED_PROP(half4, _EdgeSSSColor)
                UNITY_DEFINE_INSTANCED_PROP(half, _Roughness)
                UNITY_DEFINE_INSTANCED_PROP(half, _PulseSpeed)
                UNITY_DEFINE_INSTANCED_PROP(half, _FlowStrength)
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

            half4 frag(Varyings IN) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(IN);

                half3 baseCol = UNITY_ACCESS_INSTANCED_PROP(Props, _BaseColor).rgb;
                half3 edgeCol = UNITY_ACCESS_INSTANCED_PROP(Props, _EdgeSSSColor).rgb;
                half roughness = UNITY_ACCESS_INSTANCED_PROP(Props, _Roughness);
                half pulseSpeed = UNITY_ACCESS_INSTANCED_PROP(Props, _PulseSpeed);
                half flowStrength = UNITY_ACCESS_INSTANCED_PROP(Props, _FlowStrength);

                float3 n = normalize(IN.normalWS);
                float3 v = normalize(IN.viewDirWS);
                half fresnel = pow(1.0h - saturate(dot(n, v)), 2.8h);

                // Subtle organic wet ripple modulation
                half pulse = 0.5h + 0.5h * sin(_Time.y * pulseSpeed + IN.positionWS.x * 28.0h);
                half3 albedo = lerp(baseCol, edgeCol, saturate(fresnel * 0.85h + pulse * flowStrength * 0.35h));

                Light mainLight = GetMainLight(IN.shadowCoord);
                half ndotl = saturate(dot(n, mainLight.direction));
                float3 hVec = normalize(mainLight.direction + v);
                half shininess = lerp(220.0h, 24.0h, roughness);
                half wetSpec = pow(saturate(dot(n, hVec)), shininess) * (0.85h + pulse * flowStrength * 0.25h);

                half3 color = albedo * (SampleSH(n) * 0.45h + mainLight.color * (0.25h + ndotl * 0.85h)) * mainLight.shadowAttenuation;
                color += mainLight.color * wetSpec * mainLight.shadowAttenuation;

                // Crisp mirror-like reflection of overhead surgical lamp on wet blood
                float3 reflDir = reflect(-v, n);
                half3 envRefl = GlossyEnvironmentReflection(reflDir, roughness, 1.0h);
                color += envRefl * (0.18h + fresnel * 0.45h);

                return half4(color, 1.0h);
            }
            ENDHLSL
        }
    }
}
