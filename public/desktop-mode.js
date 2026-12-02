(function () {
  // Request Desktop Site changes the browser UA, but leaves its touch input intact.
  // Keep ordinary mobile browsers and installed apps on their existing presentation.
  var installed = window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches || navigator.standalone === true;
  var mobileBrowser = /Android|Mobi|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (installed || mobileBrowser || !navigator.userAgent || !(navigator.maxTouchPoints > 0)) return;

  var styles = document.getElementById('mb-desktop-styles');
  var viewport = document.querySelector('meta[name="viewport"]');
  if (!styles || !viewport) return;

  // Chrome's requested desktop viewport is 980px. Some other browsers keep the
  // device viewport; give only this desktop-on-touch case the same wide canvas.
  if (window.innerWidth < 980) viewport.content = 'width=980, viewport-fit=cover';
  styles.media = '(min-width: 980px)';
}());
