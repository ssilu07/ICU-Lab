using System;
using System.Collections;
using TMPro;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace TraumaCraft.Simulation
{
    /// <summary>
    /// Tactile 3D Mobile Button Juice (game-feel SKILL.md).
    /// Physically depresses button with spring bounce using unscaled time so it stays crisp during hit-stop or pause.
    /// </summary>
    public class TactileButtonJuice : MonoBehaviour, IPointerDownHandler, IPointerUpHandler, IPointerExitHandler
    {
        public float PressScale = 0.94f;
        public float PressOffsetY = -4f;
        public float SpringSpeed = 18f;

        private RectTransform _rt;
        private Vector3 _restScale = Vector3.one;
        private Vector2 _restPos;
        private bool _capturedRest;
        private bool _isPressed;
        private float _popBoost;

        private void Awake()
        {
            _rt = GetComponent<RectTransform>();
            CaptureRest();
        }

        private void CaptureRest()
        {
            if (_capturedRest || _rt == null) return;
            _restScale = _rt.localScale;
            _restPos = _rt.anchoredPosition;
            _capturedRest = true;
        }

        public void OnPointerDown(PointerEventData eventData)
        {
            CaptureRest();
            _isPressed = true;
        }

        public void OnPointerUp(PointerEventData eventData)
        {
            if (_isPressed) _popBoost = 0.06f;
            _isPressed = false;
        }

        public void OnPointerExit(PointerEventData eventData)
        {
            _isPressed = false;
        }

        private void Update()
        {
            if (!_capturedRest || _rt == null) return;
            float dt = Time.unscaledDeltaTime;
            _popBoost = Mathf.MoveTowards(_popBoost, 0f, dt * 0.45f);

            float targetScaleMul = _isPressed ? PressScale : (1f + _popBoost);
            Vector3 targetScale = _restScale * targetScaleMul;
            Vector2 targetPos = _isPressed ? (_restPos + new Vector2(0f, PressOffsetY)) : _restPos;

            float t = 1f - Mathf.Exp(-SpringSpeed * dt);
            _rt.localScale = Vector3.Lerp(_rt.localScale, targetScale, t);
            _rt.anchoredPosition = Vector2.Lerp(_rt.anchoredPosition, targetPos, t);
        }
    }
}

