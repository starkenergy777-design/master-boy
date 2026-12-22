(function () {
  // There are exactly two current presentations. An installed touch app must
  // never inherit a requested-desktop canvas from the browser which launched it.
  var styles = document.getElementById('mb-desktop-styles');
  var viewport = document.querySelector('meta[name="viewport"]');
  if (!styles || !viewport) return;
  var root = document.documentElement;
  var normalViewport = viewport.content;
  var standalone = window.matchMedia('(display-mode: standalone)');
  var minimal = window.matchMedia('(display-mode: minimal-ui)');
  var touch = navigator.maxTouchPoints > 0;
  var mobileUA = /Android|Mobi|iPhone|iPad|iPod/i.test(navigator.userAgent);
  var requestedDesktop = touch && !!navigator.userAgent && !mobileUA;
  var canvas = window.matchMedia('(min-width: 980px)');
  var phoneWidth = function () {
    var width = window.screen && window.screen.width;
    return Number.isFinite(width) && width > 0 && width < 980 ? Math.round(width) : 0;
  };
  var forceInstalledWidth = false;
  var fitPending = false;
  function setPresentation(mode) {
    var changed = root.dataset.mbPresentation !== mode;
    root.dataset.mbPresentation = mode;
    styles.media = mode === 'desktop' ? '(min-width: 980px)' : 'not all';
    if (changed && window.dispatchEvent) window.dispatchEvent(new Event('mb-presentation-change'));
  }
  function fitInstalledCanvas() {
    // Some Android browser builds retain the layout viewport even after an
    // explicit viewport update. Fit CSS pixels only in that residual case.
    // This is not browser/page zoom and does not disable accessibility zoom.
    var installed = standalone.matches || minimal.matches || navigator.standalone === true;
    var width = phoneWidth();
    var layoutWidth = window.innerWidth;
    if (installed && (touch || mobileUA) && width && layoutWidth >= 980 && layoutWidth > width) {
      root.dataset.mbForcedCanvas = 'true';
      root.style.setProperty('--mb-app-canvas-scale', String(layoutWidth / width));
    } else {
      delete root.dataset.mbForcedCanvas;
      root.style.removeProperty('--mb-app-canvas-scale');
    }
  }
  function scheduleFit() {
    if (!window.requestAnimationFrame || fitPending) return;
    fitPending = true;
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        fitPending = false;
        fitInstalledCanvas();
      });
    });
  }
  function update() {
    var installed = standalone.matches || minimal.matches || navigator.standalone === true;
    var installedTouch = installed && (touch || mobileUA);
    if (installedTouch) {
      // Explicit width is necessary when Chrome retains its 980px desktop viewport.
      // Do not use page zoom or disable user zoom.
      var width = phoneWidth();
      forceInstalledWidth = forceInstalledWidth || requestedDesktop || window.innerWidth >= 980;
      var content = width && forceInstalledWidth
        ? normalViewport.replace(/width\s*=\s*device-width/i, 'width=' + width)
        : normalViewport;
      if (viewport.content !== content) viewport.content = content;
      setPresentation('mobile');
      scheduleFit();
      return;
    }
    forceInstalledWidth = false;
    if (requestedDesktop && !installed) {
      if (window.innerWidth < 980 && viewport.content !== 'width=980, viewport-fit=cover') {
        viewport.content = 'width=980, viewport-fit=cover';
      }
      setPresentation('desktop');
      scheduleFit();
      return;
    }
    // Wide ordinary desktop windows get the new desktop design, including the
    // formerly uncovered 980–1023px interval; all other windows get mobile.
    if (viewport.content !== normalViewport) viewport.content = normalViewport;
    var desktop = !touch && !mobileUA && canvas.matches;
    setPresentation(desktop ? 'desktop' : 'mobile');
    scheduleFit();
  }
  update();
  window.addEventListener('resize', scheduleFit);
  canvas.addEventListener && canvas.addEventListener('change', update);
  standalone.addEventListener && standalone.addEventListener('change', update);
  minimal.addEventListener && minimal.addEventListener('change', update);
  window.addEventListener('orientationchange', function () {
    if (standalone.matches || minimal.matches || navigator.standalone === true) {
      window.setTimeout(update, 100);
    }
  });
}());
