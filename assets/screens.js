// The "See it in action" row on the homepage: arrow buttons, and a large view with next/previous (buttons, arrow
// keys, swipe) and a tap to zoom. Without JavaScript each picture is a plain link to the full-size file.
(function () {
  var row = document.querySelector('.shots');
  if (!row) return;
  var links = [].slice.call(row.querySelectorAll('.shot-open'));
  var navs = [].slice.call(document.querySelectorAll('[data-shots]'));

  function updateNav() {
    var max = row.scrollWidth - row.clientWidth - 4;
    navs[0].disabled = row.scrollLeft <= 4;
    navs[1].disabled = row.scrollLeft >= max;
  }
  navs.forEach(function (button) {
    button.addEventListener('click', function () {
      var dir = button.getAttribute('data-shots') === 'next' ? 1 : -1;
      row.scrollBy({ left: dir * row.clientWidth * 0.75, behavior: 'smooth' });
    });
  });
  row.addEventListener('scroll', updateNav, { passive: true });
  window.addEventListener('resize', updateNav);
  updateNav();

  var box = document.createElement('dialog');
  if (!box.showModal) return;
  box.className = 'shot-box';
  box.setAttribute('aria-label', 'App screen, large');
  box.innerHTML =
    '<button type="button" class="shot-close" aria-label="Close">&times;</button>' +
    '<div class="shot-stage"><img alt="" /></div>' +
    '<div class="shot-bar"><button type="button" aria-label="Previous screen">&#8249;</button><p aria-live="polite"></p>' +
    '<button type="button" aria-label="Next screen">&#8250;</button></div>';
  document.body.appendChild(box);
  var stage = box.querySelector('.shot-stage');
  var img = box.querySelector('img');
  var caption = box.querySelector('p');
  var arrows = box.querySelectorAll('.shot-bar button');
  var index = 0;

  function show(i) {
    index = (i + links.length) % links.length;
    stage.classList.remove('zoomed');
    img.src = links[index].getAttribute('href');
    img.alt = links[index].querySelector('img').alt;
    caption.textContent = links[index].getAttribute('data-caption') + '\n' + (index + 1) + ' of ' + links.length;
  }
  links.forEach(function (link, i) {
    link.addEventListener('click', function (event) {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      show(i);
      box.showModal();
    });
  });
  arrows[0].addEventListener('click', function () { show(index - 1); });
  arrows[1].addEventListener('click', function () { show(index + 1); });
  box.querySelector('.shot-close').addEventListener('click', function () { box.close(); });
  img.addEventListener('click', function () {
    stage.classList.toggle('zoomed');
    stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2;
  });
  stage.addEventListener('click', function (event) { if (event.target === stage) box.close(); });
  box.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowLeft') show(index - 1);
    if (event.key === 'ArrowRight') show(index + 1);
  });

  var startX = null;
  var startY = 0;
  stage.addEventListener('touchstart', function (event) {
    startX = event.touches.length === 1 && !stage.classList.contains('zoomed') ? event.touches[0].clientX : null;
    startY = event.touches[0].clientY;
  }, { passive: true });
  stage.addEventListener('touchend', function (event) {
    if (startX === null) return;
    var dx = event.changedTouches[0].clientX - startX;
    var dy = event.changedTouches[0].clientY - startY;
    startX = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) show(index + (dx < 0 ? 1 : -1));
  });
})();
