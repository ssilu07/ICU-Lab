Shader "TraumaCraft/URP_XRayScannerMask"
{
    Properties
    {
        _TintColor ("Scanner Glass Tint", Color) = (0.015, 0.12, 0.20, 0.56)
        _GridColor ("Reticle & Depth Tick Color", Color) = (0.14, 0.92, 1.0, 0.85)
        _SweepSpeed ("Ultrasound Sweep Speed", Range(0.1, 3.0)) = 0.65
        [IntRange] _StencilRef ("Stencil Reference", Range(0, 255)) = 7
    }

    SubShader
    {
        Tags
        {
            "RenderPipeline" = "UniversalPipeline"
            "RenderType" = "Transparent"
            "Queue" = "Transparent+10"
        }

        // Stamps Stencil Ref 7 onto the scanner screen area so X-Ray organs/bones render strictly inside it
        Stencil
        {
            Ref [_StencilRef]
            Comp Always
            Pass Replace
        }

        Pass
        {
            Name "XRayMaskWindow"
            Tags { "LightMode" = "UniversalForward" }

            Blend SrcAlpha OneMinusSrcAlpha
            ZWrite Off
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float2 uv         : TEXCOORD0;
            };

            struct Varyings
            {
                float4 positionHCS : SV_POSITION;
                float2 uv          : TEXCOORD0;
            };

            CBUFFER_START(UnityPerMaterial)
                half4 _TintColor;
                half4 _GridColor;
                half _SweepSpeed;
            CBUFFER_END

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                OUT.positionHCS = TransformObjectToHClip(IN.positionOS.xyz);
                OUT.uv = IN.uv;
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                float2 uv = IN.uv;

                // 1. Fine Diagnostic Grid
                float2 grid = abs(frac(uv * 10.0 - 0.5) - 0.5) / max(fwidth(uv * 10.0), 0.0001);
                half gridLine = 1.0h - saturate(min(grid.x, grid.y));

                // 2. Moving Horizontal Ultrasound Sweep Bar with Soft Trail
                float sweepY = frac(_Time.y * _SweepSpeed);
                float distToSweep = uv.y - sweepY;
                half sweepCore = smoothstep(0.025, 0.0, abs(distToSweep));
                half sweepTrail = smoothstep(0.16, 0.0, distToSweep) * step(0.0, distToSweep) * 0.45h;

                // 3. Corner Reticle Brackets
                float2 edge = min(uv, 1.0 - uv);
                half inCornerX = step(edge.x, 0.14) * step(edge.y, 0.022);
                half inCornerY = step(edge.y, 0.14) * step(edge.x, 0.022);
                half cornerReticle = saturate((inCornerX + inCornerY) * step(0.012, min(edge.x, edge.y)));

                // 4. Millimeter Depth Ticks along Left & Right Edges
                half nearSideEdge = step(edge.x, 0.048) * step(0.08, uv.y) * step(uv.y, 0.92);
                float tickPhase = frac(uv.y * 24.0);
                half majorTick = step(abs(frac(uv.y * 6.0) - 0.5), 0.06) * step(edge.x, 0.055);
                half minorTick = step(abs(tickPhase - 0.5), 0.10) * step(edge.x, 0.032);
                half depthTicks = saturate((majorTick + minorTick) * nearSideEdge);

                // 5. Center Crosshair Hairline
                float2 centerDist = abs(uv - 0.5);
                half crosshair = (step(centerDist.x, 0.004) * step(centerDist.y, 0.055) +
                                  step(centerDist.y, 0.004) * step(centerDist.x, 0.055)) * 0.65h;

                // Combine HDR reticle + sweep so URP Selective Bloom catches the scanner reticle softly
                half4 col = _TintColor;
                half reticleMask = saturate(gridLine * 0.16h + cornerReticle * 0.95h + depthTicks * 0.80h + crosshair);
                half3 hdrCyan = _GridColor.rgb * 1.45h;
                col.rgb += hdrCyan * (reticleMask + sweepCore * 0.95h + sweepTrail);
                col.a = saturate(_TintColor.a + reticleMask * 0.35h + sweepCore * 0.35h);
                return col;
            }
            ENDHLSL
        }
    }
}
