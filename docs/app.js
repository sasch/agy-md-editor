(() => {
  const REPO = 'sasch/agy-md-editor';
  const FALLBACK_VERSION = 'v0.15.0';

  // Highlight the visitor's OS download button gently
  function highlightOS() {
    const ua = (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '').toLowerCase();
    const isWin = ua.includes('win');
    const isLinux = ua.includes('linux') && !ua.includes('android');

    const targetOS = isWin ? 'windows' : isLinux ? 'linux' : null;
    if (!targetOS) return;

    document.querySelectorAll(`[data-os-cta="${targetOS}"]`).forEach((btn) => {
      btn.classList.add('btn-os-recommended');
    });
  }

  // Fetch the latest GitHub release tag (falls back cleanly to static /releases/latest/download/ URLs)
  async function hydrateLatestRelease() {
    const versionEls = document.querySelectorAll('[data-release-version]');
    const releaseLinks = document.querySelectorAll('[data-release-notes-link]');

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) return;
      const data = await res.json();
      const tag = typeof data?.tag_name === 'string' && data.tag_name.trim() ? data.tag_name.trim() : FALLBACK_VERSION;

      versionEls.forEach((el) => {
        el.textContent = tag;
      });

      if (typeof data?.html_url === 'string' && data.html_url.startsWith('https://github.com/')) {
        releaseLinks.forEach((a) => {
          a.setAttribute('href', data.html_url);
        });
      }

      // Wire direct asset URLs if present in the API response
      if (Array.isArray(data?.assets)) {
        const linuxAsset = data.assets.find((a) => a.name === 'agy-md-editor');
        const winAsset = data.assets.find((a) => a.name === 'agy-md-editor.exe');
        if (linuxAsset?.browser_download_url) {
          document.querySelectorAll('[data-download="linux"]').forEach((a) => {
            a.setAttribute('href', linuxAsset.browser_download_url);
          });
        }
        if (winAsset?.browser_download_url) {
          document.querySelectorAll('[data-download="windows"]').forEach((a) => {
            a.setAttribute('href', winAsset.browser_download_url);
          });
        }
      }
    } catch {
      // Offline or GitHub API rate-limited: static /releases/latest/download/ links remain active
    }
  }

  // Click-to-zoom screenshot lightbox with keyboard navigation
  function setupLightbox() {
    const lightbox = document.getElementById('lightbox');
    const lbImg = document.getElementById('lightbox-img');
    const lbCaption = document.getElementById('lightbox-caption');
    const lbCounter = document.getElementById('lightbox-counter');
    const btnClose = document.getElementById('lightbox-close');
    const btnPrev = document.getElementById('lightbox-prev');
    const btnNext = document.getElementById('lightbox-next');

    if (!lightbox || !lbImg || !lbCaption) return;

    const triggers = Array.from(document.querySelectorAll('[data-lightbox-src]'));
    let currentIndex = 0;
    let lastFocused = null;

    function render(index) {
      currentIndex = (index + triggers.length) % triggers.length;
      const el = triggers[currentIndex];
      lbImg.src = el.getAttribute('data-lightbox-src') || '';
      lbImg.alt = el.getAttribute('data-lightbox-caption') || '';
      lbCaption.textContent = el.getAttribute('data-lightbox-caption') || '';
      if (lbCounter) {
        lbCounter.textContent = `${currentIndex + 1} / ${triggers.length}`;
      }
    }

    function open(index) {
      lastFocused = document.activeElement;
      render(index);
      lightbox.classList.add('open');
      lightbox.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      btnClose?.focus();
    }

    function close() {
      lightbox.classList.remove('open');
      lightbox.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      if (lastFocused && typeof lastFocused.focus === 'function') {
        lastFocused.focus();
      }
    }

    triggers.forEach((el, idx) => {
      el.addEventListener('click', () => open(idx));
    });

    btnClose?.addEventListener('click', close);
    btnPrev?.addEventListener('click', () => render(currentIndex - 1));
    btnNext?.addEventListener('click', () => render(currentIndex + 1));

    lightbox.addEventListener('click', (e) => {
      if (e.target === lightbox) close();
    });

    document.addEventListener('keydown', (e) => {
      if (!lightbox.classList.contains('open')) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') render(currentIndex - 1);
      else if (e.key === 'ArrowRight') render(currentIndex + 1);
    });
  }

  // Copy buttons for CLI install snippets
  function setupCopyButtons() {
    document.querySelectorAll('[data-copy-target]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-copy-target');
        const target = id ? document.getElementById(id) : null;
        if (!target) return;
        try {
          await navigator.clipboard.writeText(target.textContent.trim());
          const prev = btn.textContent;
          btn.textContent = 'Copied';
          btn.classList.add('copied');
          setTimeout(() => {
            btn.textContent = prev;
            btn.classList.remove('copied');
          }, 1600);
        } catch {
          // Clipboard API unavailable in restricted context
        }
      });
    });
  }

  highlightOS();
  hydrateLatestRelease();
  setupLightbox();
  setupCopyButtons();
})();
