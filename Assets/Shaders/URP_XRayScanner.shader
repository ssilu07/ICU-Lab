Shader "TraumaCraft/URP_XRayScanner"
{
    Properties
    {
        _XRayColor ("X-Ray Cyan Fresnel Color", Color) = (0.16, 0.94, 1.0, 0.95)
        _CoreColor ("Internal Core Color", Color) = (0.03, 0.24, 0.42, 0.42)
        _AlertColor ("Pathology HDR Crimson Color", Color) = (1.65, 0.16, 0.12, 1.0)
        _IsPathology ("Pathology Highlight (0-1)", Range(0, 1)) = 0
        _FresnelPower ("Fresnel Sharpness", Range(0.5, 6.0)) = 2.2
        _PulseSpeed ("Pathology Pulse Speed", Range(0, 12)) = 6.0
        _ScanlineDensity ("Scanline Density", Range(20, 200)) = 95.0
        [IntRange] _StencilRef ("Stencil Reference", Range(0, 255)) = 7
    }

    SubShader
    {
        Tags
        {
            "RenderPipeline" = "UniversalPipeline"
            "RenderType" = "Transparent"
            "Queue" = "Transparent+50"
        }

        // Renders strictly inside pixels stamped by URP_XRayScannerMask (Stencil Ref 7)
        Stencil
        {
            Ref [_StencilRef]
            Comp Equal
            Pass Keep
        }

        Pass
        {
            Name "XRayInternalPass"
            Tags { "LightMode" = "UniversalForward" }

            Blend SrcAlpha OneMinusSrcAlpha
            ZWrite Off
            ZTest Always
            Cull Back

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionHCS : SV_POSITION;
                float3 normalWS    : TEXCOORD0;
                float3 viewDirWS   : TEXCOORD1;
                float3 positionWS  : TEXCOORD2;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            UNITY_INSTANCING_BUFFER_START(Props)
                UNITY_DEFINE_INSTANCED_PROP(half4, _XRayColor)
                UNITY_DEFINE_INSTANCED_PROP(half4, _CoreColor)
                UNITY_DEFINE_INSTANCED_PROP(half4, _AlertColor)
                UNITY_DEFINE_INSTANCED_PROP(half, _IsPathology)
                UNITY_DEFINE_INSTANCED_PROP(half, _FresnelPower)
                UNITY_DEFINE_INSTANCED_PROP(half, _PulseSpeed)
                UNITY_DEFINE_INSTANCED_PROP(half, _ScanlineDensity)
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
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(IN);

                half4 xrayColor = UNITY_ACCESS_INSTANCED_PROP(Props, _XRayColor);
                half4 coreColor = UNITY_ACCESS_INSTANCED_PROP(Props, _CoreColor);
                half4 alertColor = UNITY_ACCESS_INSTANCED_PROP(Props, _AlertColor);
                half isPathology = UNITY_ACCESS_INSTANCED_PROP(Props, _IsPathology);
                half fresnelPower = UNITY_ACCESS_INSTANCED_PROP(Props, _FresnelPower);
                half pulseSpeed = UNITY_ACCESS_INSTANCED_PROP(Props, _PulseSpeed);
                half scanDensity = UNITY_ACCESS_INSTANCED_PROP(Props, _ScanlineDensity);

                float3 n = normalize(IN.normalWS);
                float3 v = normalize(IN.viewDirWS);
                half fresnel = pow(1.0h - saturate(dot(n, v)), fresnelPower);

                // Medical scanline modulation across world coordinates
                half scanline = 0.84h + 0.16h * sin(IN.positionWS.x * scanDensity + _Time.y * 6.5h);

                // Healthy cyan Fresnel X-Ray vs Pulsing HDR Crimson Pathology Highlight
                half4 healthyCol = lerp(coreColor, xrayColor * 1.25h, fresnel);
                half pulse = 0.52h + 0.48h * sin(_Time.y * pulseSpeed);
                half4 pathologyCol = lerp(alertColor * 0.55h, alertColor * (1.25h + pulse * 0.75h), saturate(fresnel + 0.35h));

                half4 finalCol = lerp(healthyCol, pathologyCol, isPathology);
                finalCol.rgb *= scanline * (1.0h + fresnel * 0.75h);
                finalCol.a = saturate(finalCol.a + fresnel * 0.48h + isPathology * 0.25h);
                return finalCol;
            }
            ENDHLSL
        }
    }
}
