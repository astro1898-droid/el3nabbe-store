// Meta Pixel و Google Analytics — بيشتغلوا بس لو حطيت الـ IDs في متغيرات Vercel:
// VITE_META_PIXEL_ID  و  VITE_GA_ID
const PIXEL = import.meta.env.VITE_META_PIXEL_ID;
const GA = import.meta.env.VITE_GA_ID;

export function initAnalytics() {
  if (PIXEL && !window.fbq) {
    /* eslint-disable */
    !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s) }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
    window.fbq('init', PIXEL);
  }
  if (GA && !window.gtag) {
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${GA}`;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', GA, { send_page_view: false });
  }
}

export function pageView(path) {
  if (PIXEL && window.fbq) window.fbq('track', 'PageView');
  if (GA && window.gtag) window.gtag('event', 'page_view', { page_path: path, page_title: document.title });
}

// name: AddToCart | InitiateCheckout | Lead
export function track(name, { value, items = [] } = {}) {
  if (PIXEL && window.fbq) window.fbq('track', name, { value, currency: 'EGP', content_ids: items, content_type: 'product' });
  const ga = { AddToCart: 'add_to_cart', InitiateCheckout: 'begin_checkout', Lead: 'generate_lead' }[name];
  if (GA && window.gtag && ga) window.gtag('event', ga, { value, currency: 'EGP', items: items.map((id) => ({ item_id: id })) });
}
