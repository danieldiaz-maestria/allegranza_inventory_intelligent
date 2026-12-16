/* Editorial site: presentation only. Auth uses the existing application dialog. */
(() => {
  'use strict';
  const home = document.getElementById('projectHome');
  const gallery = document.getElementById('projectGallery');
  const image = document.getElementById('galleryImage');
  const title = document.getElementById('galleryTitle');
  const caption = document.getElementById('galleryCaption');
  const count = document.getElementById('galleryCount');
  const previous = document.getElementById('galleryPrev');
  const next = document.getElementById('galleryNext');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const photos = [
    ['fachadas-ocaso','Fachadas al atardecer','homes'],
    ['fachadas-perspectiva','Perspectiva de fachadas','homes'],
    ['fachadas-dia','Fachadas durante el día','homes'],
    ['fachadas-noche','Iluminación de fachadas','homes'],
    ['sala-luminosa','Sala y comedor','interiors'],
    ['sala-comedor','Espacios de encuentro','interiors'],
    ['sala-patio','Sala y patio','interiors'],
    ['patio-interior','Patio interior','interiors'],
    ['cocina','Cocina','interiors'],
    ['alcoba','Alcoba','interiors'],
    ['alcoba-acceso','Acceso a alcoba','interiors'],
    ['sala-detalle','Detalle de sala','interiors'],
    ['escalera','Escalera','interiors'],
    ['escalera-detalle','Detalle de circulación','interiors'],
    ['comedor','Comedor','interiors'],
    ['escalera-madera','Materiales interiores','interiors'],
    ['pasillo','Circulación interior','interiors'],
    ['sala-escalera','Sala y escalera','interiors'],
    ['sala-vertical','Detalle de iluminación','interiors'],
    ['escalera-superior','Vista superior de la escalera','interiors'],
    ['piscina','Piscina y terraza','pool'],
    ['zonas-verdes','Zonas deportivas y verdes','green'],
    ['parque','Parque del conjunto','green'],
    ['club-social','Edificación social','club'],
    ['club-detalle','Detalle arquitectónico del club','club'],
    ['porteria','Portería','club'],
    ['porteria-detalle','Acceso peatonal','club']
  ];
  const names = {all:'Galería del proyecto',homes:'Arquitectura exterior',interiors:'Diseño interior',pool:'Piscina',green:'Deporte y naturaleza',club:'Zonas sociales y acceso'};
  let activePhotos = photos, index = 0, returnFocus = null;
  function renderPhoto() {
    const [file, description] = activePhotos[index];
    image.src = './assets/project/' + file + '.webp';
    image.alt = description + ' — imagen arquitectónica ilustrativa de Allegranza';
    caption.textContent = description;
    count.textContent = String(index + 1).padStart(2, '0') + ' / ' + String(activePhotos.length).padStart(2, '0');
    previous.disabled = activePhotos.length < 2;
    next.disabled = activePhotos.length < 2;
  }
  function move(step) { index = (index + step + activePhotos.length) % activePhotos.length; renderPhoto(); }
  document.querySelectorAll('[data-gallery]').forEach(button => button.addEventListener('click', () => {
    const group = button.dataset.gallery;
    activePhotos = group === 'all' ? photos : photos.filter(item => item[2] === group);
    index = 0; returnFocus = button; title.textContent = names[group]; renderPhoto(); gallery.showModal();
    document.getElementById('galleryClose').focus();
  }));
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  document.getElementById('galleryClose').addEventListener('click', () => gallery.close());
  gallery.addEventListener('click', event => { if (event.target === gallery) gallery.close(); });
  gallery.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); move(event.key === 'ArrowLeft' ? -1 : 1); }
  });
  gallery.addEventListener('close', () => returnFocus?.focus({preventScroll:true}));
  document.getElementById('projectAuth').addEventListener('click', () => document.getElementById('headerAuthButton').click());
  document.querySelector('.project-back-link').addEventListener('click', event => {
    event.preventDefault();
    if (document.body.classList.contains('nav-open')) document.getElementById('menuClose').click();
    home.scrollIntoView({behavior:reducedMotion.matches?'instant':'smooth',block:'start'});
    home.querySelector('.project-brand').focus({preventScroll:true});
  });
  // Keep in-page navigation keyboard-friendly and avoid interfering with auth URL fragments.
  home.querySelectorAll('a[href^="#"]').forEach(anchor => anchor.addEventListener('click', event => {
    const target = document.querySelector(anchor.getAttribute('href'));
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({behavior:reducedMotion.matches?'instant':'smooth',block:'start'});
    if(target.id==='app') target.focus({preventScroll:true});
  }));
  if ('IntersectionObserver' in window && !reducedMotion.matches) {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('revealed'); observer.unobserve(entry.target); }
    }), {threshold:0.10});
    home.querySelectorAll('.reveal').forEach(node => { node.classList.add('reveal-ready'); observer.observe(node); });
  }
})();
