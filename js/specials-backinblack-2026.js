// BACK in BLACK 2026 (SG): ported from the TH preview page, favourites removed (SG has no favourite buttons)
const initBackInBlack2026 = () => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  AOS.init({ once: true, duration: 800, disable: reduceMotion });

  // Product rows (native overflow-x scroll): mobile progress bar follows the scroll position
  document.querySelectorAll('.js-bib26-lineup').forEach((row) => {
    const bar = row.parentElement.querySelector('.js-bib26-progress');
    if (!bar) return;
    const updateProgress = () => {
      const visible = row.clientWidth / row.scrollWidth;
      const maxScroll = row.scrollWidth - row.clientWidth;
      const ratio = maxScroll > 0 ? row.scrollLeft / maxScroll : 1;
      bar.style.width = `${(visible + ratio * (1 - visible)) * 100}%`;
    };
    row.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('resize', updateProgress);
    updateProgress();
  });

  // Parallax: the image moves slower than the page, limited to its overflow above/below the frame so no gap shows
  const parallaxImages = [...document.querySelectorAll('.js-bib26-parallax')];
  if (parallaxImages.length && !reduceMotion) {
    const frameOf = (image) => image.closest('.overflow-hidden');
    let ranges = [];
    let ticking = false;

    const measure = () => {
      ranges = parallaxImages.map((image) => {
        image.style.transform = '';
        const frame = frameOf(image).getBoundingClientRect();
        const rect = image.getBoundingClientRect();
        return { up: frame.top - rect.top, down: rect.bottom - frame.bottom };
      });
    };

    const update = () => {
      ticking = false;
      const viewport = window.innerHeight;
      parallaxImages.forEach((image, index) => {
        const frame = frameOf(image).getBoundingClientRect();
        if (frame.bottom < 0 || frame.top > viewport) return;
        const progress = (viewport - frame.top) / (viewport + frame.height);
        const { up, down } = ranges[index];
        image.style.transform = `translate3d(0, ${-down + (up + down) * progress}px, 0)`;
      });
    };

    const requestUpdate = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    };

    measure();
    update();
    window.addEventListener('scroll', requestUpdate, { passive: true });
    window.addEventListener('resize', () => {
      measure();
      update();
    });
  }

  // Material index -> lineup sections; scroll-margin on the targets keeps them below the fixed header
  document.querySelectorAll('.js-bib26-smooth-scroll').forEach((link) => {
    link.addEventListener('click', (event) => {
      const hash = link.getAttribute('href');
      const target = document.querySelector(hash);
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      history.pushState(null, '', hash);
    });
  });

  // Titanium colour swatches: update name, image and ONLINE STORE ?sku=
  document.querySelectorAll('.js-bib26-swatch').forEach((swatch) => {
    swatch.addEventListener('click', () => {
      const product = swatch.closest('.js-bib26-product');
      const { color, storeUrl, image } = swatch.dataset;
      const label = `${product.dataset.code} ${color}`;
      const productImage = product.querySelector('.js-bib26-product-image');

      product.querySelectorAll('.js-bib26-swatch').forEach((item) => item.setAttribute('aria-pressed', String(item === swatch)));
      product.querySelector('.js-bib26-product-name').textContent = label;
      product.querySelectorAll('.js-bib26-store, .js-bib26-store-link').forEach((link) => {
        link.href = storeUrl;
      });
      productImage.src = image;
      productImage.alt = label;
    });
  });
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initBackInBlack2026);
} else {
  initBackInBlack2026();
}
