Shader "TraumaCraft/URP_VolumetricLampCone"
{
    Properties
    {
        _ConeColor ("Surgical Light Cone Color (5600K)", Color) = (0.94, 0.98, 1.0, 1.0)
        _Intensity ("Volumetric Opacity", Range(0.0, 0.45)) = 0.085
        _FresnelPower ("Edge Softness Fresnel", Range(0.5, 5.0)) = 2.2
        _VerticalFade ("Bottom Fade Sharpness", Range(0.5, 4.0)) = 1.65
    }

    SubShader
    {
        Tags
        {
            "RenderPipeline" = "UniversalPipeline"
            "RenderType" = "Transparent"
            "Queue" = "Transparent+20"
            "IgnoreProjector" = "True"
        }

        Pass
        {
            Name "VolumetricLampCone"
            Tags { "LightMode" = "UniversalForward" }

            Blend SrcAlpha One
            ZWrite Off
            Cull Back

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float2 uv         : TEXCOORD0;
            };

            struct Varyings
            {
                float4 positionHCS : SV_POSITION;
                float3 normalWS    : TEXCOORD0;
                float3 viewDirWS   : TEXCOORD1;
                float2 uv          : TEXCOORD2;
            };

            CBUFFER_START(UnityPerMaterial)
                half4 _ConeColor;
                half _Intensity;
                half _FresnelPower;
                half _VerticalFade;
            CBUFFER_END

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                VertexPositionInputs posInputs = GetVertexPositionInputs(IN.positionOS.xyz);
                VertexNormalInputs normInputs = GetVertexNormalInputs(IN.normalOS);
                OUT.positionHCS = posInputs.positionCS;
                OUT.normalWS = normInputs.normalWS;
                OUT.viewDirWS = GetWorldSpaceNormalizeViewDir(posInputs.positionWS);
                OUT.uv = IN.uv;
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                float3 n = normalize(IN.normalWS);
                float3 v = normalize(IN.viewDirWS);

                // Soft Fresnel fade-out at cone edges so there are zero hard geometric lines
                half edgeFade = pow(saturate(abs(dot(n, v))), _FresnelPower);
                // Fade smoothly from lamp dome (uv.y = 1) down toward operating table (uv.y = 0)
                half heightFade = pow(saturate(IN.uv.y), _VerticalFade) * smoothstep(1.0h, 0.85h, IN.uv.y);

                half alpha = saturate(edgeFade * heightFade * _Intensity);
                return half4(_ConeColor.rgb, alpha);
            }
            ENDHLSL
        }
    }
}
