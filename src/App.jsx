import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabaseClient';
import { PERFUMES, STORE, SIZES, OFFERS, OFFER_ENDS, BESTSELLER, NEW_ARRIVALS, REVIEWS, EN, bySlug, minPrice } from './data';
import { noteEn } from './notes-en';
import { initAnalytics, pageView, track } from './analytics';
import {
  ShoppingBag, X, Plus, Minus, Search, Sun, Moon, Award, Compass, Package, LogOut,
  MessageCircle, Instagram, Truck, Clock, Wallet, ShieldCheck, Check, ChevronLeft, Sparkles, RefreshCw, Gift,
} from 'lucide-react';

/* ---------- أدوات عامة ---------- */
const Ctx = createContext(null);
const useApp = () => useContext(Ctx);
const POINT_VALUE = 0.5; // كل نقطة = نص جنيه
const POINT_RATE = 0.1; // بتكسب ١٠٪ من قيمة الطلب نقاط

const toLatinDigits = (s) => String(s || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
const cleanPhone = (s) => toLatinDigits(s).replace(/\D/g, '').replace(/^20(?=1)/, '0');
const isEgMobile = (s) => /^01[0125]\d{8}$/.test(cleanPhone(s));
const waLink = (text) => `https://wa.me/${STORE.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
const fmt = (n, lang) => (lang === 'ar' ? `${n} جنيه` : `EGP ${n}`);

function usePath() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const on = () => setPath(window.location.pathname);
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  const go = (to) => {
    const [p, hash] = to.split('#');
    if (p && p !== window.location.pathname) {
      window.history.pushState({}, '', to);
      setPath(p);
      if (!hash) window.scrollTo(0, 0);
    } else if (!hash) window.scrollTo({ top: 0, behavior: 'smooth' });
    if (hash) setTimeout(() => document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' }), 60);
  };
  return [path, go];
}

function Link({ to, className, children, onClick, ...rest }) {
  const { go } = useApp();
  return (
    <a href={to} className={className} {...rest}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault(); onClick?.(); go(to);
      }}>{children}</a>
  );
}

function setMeta({ title, description, path = '/', image = '/img/og.jpg', ld }) {
  document.title = title;
  const set = (sel, attr, val) => { const el = document.querySelector(sel); if (el) el.setAttribute(attr, val); };
  set('meta[name="description"]', 'content', description);
  set('meta[property="og:title"]', 'content', title);
  set('meta[property="og:description"]', 'content', description);
  set('meta[property="og:url"]', 'content', STORE.siteUrl + path);
  set('meta[property="og:image"]', 'content', STORE.siteUrl + image);
  set('link[rel="canonical"]', 'href', STORE.siteUrl + path);
  let s = document.getElementById('ld-page');
  if (!s) { s = document.createElement('script'); s.type = 'application/ld+json'; s.id = 'ld-page'; document.head.appendChild(s); }
  s.textContent = ld ? JSON.stringify(ld) : '';
}

/* ---------- عرض العطر حسب اللغة ---------- */
const pName = (p, lang) => (lang === 'ar' ? p.name : p.latin);
const pWhy = (p, lang) => {
  if (lang === 'ar') return p.why;
  const notes = p.notes ? [...p.notes.top, ...p.notes.heart].slice(0, 3).map(noteEn).join(', ') : '';
  return `${EN.family[p.family]} ${EN.gender[p.gender].toLowerCase()} scent${notes ? ` — ${notes}` : ''}.`;
};

/* ---------- التطبيق ---------- */
export default function App() {
  const [path, go] = usePath();
  const [lang, setLang] = useState(() => localStorage.getItem('el3nabbe_lang') || 'ar');
  const [theme, setTheme] = useState(() => (localStorage.getItem('el3nabbe_theme') === 'light' ? 'light' : 'dark'));
  const [cart, setCart] = useState(() => { try { return JSON.parse(localStorage.getItem('el3nabbe_cart')) || []; } catch { return []; } });
  const [cartOpen, setCartOpen] = useState(false);
  const [picker, setPicker] = useState(null); // عرض بيتختار ريحاته
  const [toast, setToast] = useState(null);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [orders, setOrders] = useState([]);
  const toastTimer = useRef();

  const t = (ar, en) => (lang === 'ar' ? ar : en);

  useEffect(() => { localStorage.setItem('el3nabbe_cart', JSON.stringify(cart)); }, [cart]);
  useEffect(() => {
    localStorage.setItem('el3nabbe_lang', lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);
  useEffect(() => {
    localStorage.setItem('el3nabbe_theme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0d0809' : '#faf5ef');
  }, [theme]);
  useEffect(() => { document.body.style.overflow = cartOpen || picker ? 'hidden' : ''; }, [cartOpen, picker]);
  useEffect(() => { initAnalytics(); }, []);
  useEffect(() => { const id = setTimeout(() => pageView(path), 50); return () => clearTimeout(id); }, [path]);
  useEffect(() => {
    if (cartOpen && cart.length) track('InitiateCheckout', { value: cart.reduce((a, i) => a + i.price * i.qty, 0), items: cart.map((i) => i.slug || i.offerId) });
  }, [cartOpen]);

  // Supabase: الدخول والنقاط والطلبات والزيارات
  useEffect(() => {
    if (!supabase) return;
    const load = async (s) => {
      setSession(s);
      if (!s) { setProfile(null); setOrders([]); return; }
      const [{ data: prof }, { data: ords }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', s.user.id).single(),
        supabase.from('orders').select('*').eq('user_id', s.user.id).order('created_at', { ascending: false }),
      ]);
      if (prof) setProfile(prof);
      if (ords) setOrders(ords);
    };
    supabase.auth.getSession().then(({ data }) => load(data.session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => load(s));
    let vid = localStorage.getItem('el3nabbe_visitor_id');
    if (!vid) {
      vid = 'visitor_' + Math.random().toString(36).slice(2, 15);
      localStorage.setItem('el3nabbe_visitor_id', vid);
      supabase.from('site_visits').insert([{ visitor_id: vid }]).then(() => {});
    }
    return () => subscription.unsubscribe();
  }, []);

  const showToast = (msg, action) => {
    clearTimeout(toastTimer.current);
    setToast({ msg, action });
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  };

  const addItem = (p, size) => {
    const key = `${p.slug}-${size}`;
    setCart((c) => (c.some((i) => i.key === key)
      ? c.map((i) => (i.key === key ? { ...i, qty: i.qty + 1 } : i))
      : [...c, { key, slug: p.slug, size, price: p.prices[size], qty: 1 }]));
    track('AddToCart', { value: p.prices[size], items: [p.slug] });
    showToast(t(`اتضاف ${p.name} · ${size} مل`, `${p.latin} · ${size} ml added`), { label: t('شوف طلبك', 'View order'), run: () => setCartOpen(true) });
  };
  const addOffer = (offer, picks) => {
    setCart((c) => [...c, { key: `${offer.id}-${Date.now()}`, offerId: offer.id, picks, price: offer.price, qty: 1 }]);
    track('AddToCart', { value: offer.price, items: [offer.id] });
    setPicker(null);
    showToast(t(`اتضافت ${offer.name}`, `${offer.nameEn} added`), { label: t('شوف طلبك', 'View order'), run: () => setCartOpen(true) });
  };
  const setQty = (key, d) => setCart((c) => c.map((i) => (i.key === key ? { ...i, qty: i.qty + d } : i)).filter((i) => i.qty > 0));

  const login = async () => {
    if (!supabase) return showToast(t('الدخول مش متاح دلوقتي', 'Sign-in is not available right now'));
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + window.location.pathname } });
    if (error) showToast(error.message);
  };
  const logout = async () => { await supabase?.auth.signOut(); showToast(t('تم تسجيل الخروج', 'Signed out')); };

  const count = cart.reduce((a, i) => a + i.qty, 0);
  const ctx = { lang, t, go, path, cart, addItem, addOffer, setQty, setCart, setPicker, setCartOpen, session, profile, setProfile, orders, setOrders, login, logout, showToast };

  let page;
  const m = path.match(/^\/p\/([^/]+)\/?$/);
  if (path === '/' || path === '') page = <Home />;
  else if (m) page = bySlug(m[1]) ? <ProductPage p={bySlug(m[1])} /> : <NotFound />;
  else if (/^\/(men|women|unisex)\/?$/.test(path)) page = <CatalogPage gender={path.replace(/\//g, '')} />;
  else if (/^\/quiz\/?$/.test(path)) page = <QuizPage />;
  else if (/^\/orders\/?$/.test(path)) page = <OrdersPage />;
  else if (/^\/rewards\/?$/.test(path)) page = <RewardsPage />;
  else page = <NotFound />;

  return (
    <Ctx.Provider value={ctx}>
      <Header count={count} theme={theme} setTheme={setTheme} setLang={setLang} />
      <main className="min-h-[70vh]">{page}</main>
      <Footer />
      <a href={waLink()} target="_blank" rel="noopener" aria-label={t('كلّمنا على واتساب', 'Chat on WhatsApp')}
        className="fixed bottom-5 z-30 grid h-14 w-14 place-items-center rounded-full bg-[#1fa855] text-white shadow-xl ltr:right-5 rtl:left-5">
        <MessageCircle className="h-6 w-6" />
      </a>
      {cartOpen && <CartDrawer onClose={() => setCartOpen(false)} />}
      {picker && <OfferPicker offer={picker} onClose={() => setPicker(null)} />}
      {toast && (
        <div role="status" className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-cream shadow-2xl ring-1 ring-ink-line dark:bg-cream dark:text-ink">
          <span className="flex items-center gap-2"><Check className="h-4 w-4 text-gold dark:text-wine" />{toast.msg}</span>
          {toast.action && <button onClick={() => { toast.action.run(); setToast(null); }} className="min-h-[40px] shrink-0 font-semibold text-gold underline-offset-4 hover:underline dark:text-wine">{toast.action.label}</button>}
        </div>
      )}
    </Ctx.Provider>
  );
}

/* ---------- الهيدر ---------- */
function Header({ count, theme, setTheme, setLang }) {
  const { t, lang, session, profile, login, logout, setCartOpen, path } = useApp();
  const nav = [
    ['/#products', t('العطور', 'Scents')],
    ['/quiz', t('المستكشف', 'Scent finder')],
    ['/orders', t('طلباتي', 'My orders')],
    ['/rewards', t('النقاط', 'Points')],
  ];
  const iconBtn = 'grid h-11 w-11 place-items-center rounded-full border border-cream-line transition hover:border-wine dark:border-ink-line';
  return (
    <header className="sticky top-0 z-40 border-b border-cream-line/70 bg-cream-soft/85 backdrop-blur-md dark:border-ink-line/70 dark:bg-ink/85">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4">
        <Link to="/" className="flex items-center gap-2" aria-label={t('العنابي — الرئيسية', 'AL-3NABBE home')}>
          <img src="/favicon.svg" alt="" width="32" height="32" className="h-8 w-8" />
          <span className="font-display text-2xl leading-none">{t('العنابي', 'AL-3NABBE')}</span>
        </Link>
        <nav className="hidden items-center gap-1 md:flex">
          {nav.map(([to, label]) => (
            <Link key={to} to={to} className={`rounded-full px-4 py-2 text-sm transition hover:text-wine dark:hover:text-gold ${path === to ? 'text-wine dark:text-gold' : 'muted'}`}>{label}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-1.5">
          <button onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} className={`${iconBtn} text-xs font-semibold`} aria-label="Language">{lang === 'ar' ? 'EN' : 'ع'}</button>
          <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className={iconBtn} aria-label={t('تغيير الألوان', 'Toggle theme')}>
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          {session ? (
            <button onClick={logout} className={`${iconBtn} hidden sm:grid`} aria-label={t('تسجيل الخروج', 'Sign out')} title={profile?.full_name || ''}><LogOut className="h-4 w-4" /></button>
          ) : (
            <button onClick={login} className="hidden min-h-[44px] rounded-full border border-cream-line px-4 text-sm font-semibold hover:border-wine dark:border-ink-line sm:block">{t('دخول', 'Sign in')}</button>
          )}
          <button onClick={() => setCartOpen(true)} className={`${iconBtn} relative`} aria-label={t('طلبك', 'Your order')}>
            <ShoppingBag className="h-[18px] w-[18px]" />
            {count > 0 && <span className="absolute -top-1 grid h-5 min-w-[20px] place-items-center rounded-full bg-wine px-1 text-[11px] font-bold text-white ltr:-right-1 rtl:-left-1">{count}</span>}
          </button>
        </div>
      </div>
      <nav className="no-scrollbar flex gap-1 overflow-x-auto border-t border-cream-line/70 px-3 py-1.5 dark:border-ink-line/70 md:hidden">
        {nav.map(([to, label]) => (
          <Link key={to} to={to} className={`shrink-0 rounded-full px-4 py-2 text-sm ${path === to ? 'bg-wine text-white' : 'muted'}`}>{label}</Link>
        ))}
      </nav>
    </header>
  );
}

/* ---------- الرئيسية ---------- */
function Home() {
  const { t, lang } = useApp();
  useEffect(() => setMeta({
    title: t('العنابي للعطور — عطور مركّزة بتركيبة خاصة', 'AL-3NABBE Perfumes — concentrated Egyptian blends'),
    description: t('العنابي براند عطور مصري. 29 عطر في 3 أحجام، تبدأ من 200 جنيه. اطلب أونلاين أو على واتساب، والتوصيل داخل القاهرة والجيزة.', 'Egyptian perfume brand: 29 scents in 3 sizes from EGP 200. Delivery in Cairo and Giza.'),
    path: '/',
  }), [lang]);
  return (<><Hero /><Offers /><Edits /><Products /><Reviews /><Story /><How /><Delivery /></>);
}

function Hero() {
  const { t, lang } = useApp();
  return (
    <section className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(155,29,50,.28),transparent_60%)]" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 md:grid-cols-2 md:py-16">
        <div className="space-y-5">
          <p className="eyebrow">AL-3NABBÉ · {t('عطور مصرية', 'Egyptian perfumes')}</p>
          <h1 className="text-5xl leading-tight md:text-7xl">{t('العنابي للعطور', 'AL-3NABBE Perfumes')}</h1>
          <p className="muted max-w-md text-lg leading-relaxed">{t('تركيبات خاصة بتتعمل هنا في مصر من زيوت عطرية مركّزة، وبتتعبّى في زجاج بليبل العنابي.', 'House blends made in Egypt from concentrated perfume oils, bottled in glass under the AL-3NABBE label.')}</p>
          <p className="text-sm muted">{t('تبدأ من', 'From')} <b className="font-display text-3xl text-ink dark:text-cream">200</b> {t('جنيه · 30 مل', 'EGP · 30 ml')}</p>
          <div className="flex flex-wrap gap-3">
            <Link to="/#products" className="btn-wine">{t('اختار عطرك', 'Choose your scent')}</Link>
            <Link to="/quiz" className="btn-ghost"><Compass className="h-4 w-4" />{t('ساعدني أختار', 'Help me choose')}</Link>
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm muted">
            <li>{t('توصيل داخل القاهرة والجيزة', 'Delivery in Cairo & Giza')}</li><li>{t('29 عطر', '29 scents')}</li><li>{t('3 أحجام: 30 · 50 · 100 مل', '3 sizes: 30 · 50 · 100 ml')}</li>
          </ul>
        </div>
        <img src="/img/hero.webp" width="1200" height="1500" alt={t('زجاجة عطر العنابي في اليد', 'An AL-3NABBE bottle in hand')} fetchpriority="high"
          className="mx-auto aspect-[4/5] w-full max-w-md rounded-[2rem] object-cover shadow-2xl" />
      </div>
    </section>
  );
}

function useCountdown(end) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  const ms = new Date(end).getTime() - now;
  if (ms <= 0) return null;
  const s = Math.floor(ms / 1000);
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

function Offers() {
  const { t, lang, setPicker } = useApp();
  const left = useCountdown(OFFER_ENDS);
  if (!left) return null; // العرض خلص → القسم يختفي
  const num = (v) => (lang === 'ar' ? String(v).padStart(2, '0').replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]) : String(v).padStart(2, '0'));
  return (
    <section className="mx-auto max-w-6xl px-4 py-6">
      <div className="rounded-[2rem] bg-gradient-to-br from-wine-deep via-[#2a0c12] to-ink p-5 text-cream md:p-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-3xl">{t('عروض محدودة', 'Limited offers')}</h2>
          <p className="rounded-full bg-black/30 px-4 py-2 text-sm" aria-live="off">
            {t('باقي', 'Ends in')} <b>{num(left.d)}</b> {t('يوم', 'd')} · <b>{num(left.h)}</b> {t('ساعة', 'h')} · <b>{num(left.m)}</b> {t('دقيقة', 'm')} · <b>{num(left.s)}</b> {t('ثانية', 's')}
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {OFFERS.map((o) => (
            <div key={o.id} className="flex flex-col justify-between gap-4 rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
              <div>
                <span className="rounded-full bg-gold px-3 py-1 text-xs font-bold text-ink">{t(`وفّر ${o.was - o.price}`, `Save ${o.was - o.price}`)}</span>
                <h3 className="mt-3 font-sans text-lg font-semibold">{t(o.name, o.nameEn)}</h3>
                <p className="text-sm text-cream/70">{t(o.sub, o.subEn)}</p>
              </div>
              <div className="flex items-center justify-between">
                <p><b className="font-display text-3xl">{o.price}</b> <span className="text-sm">{t('جنيه', 'EGP')}</span> <s className="text-sm text-cream/50">{o.was}</s></p>
                <button onClick={() => setPicker(o)} className="btn bg-gold text-ink hover:brightness-110"><Gift className="h-4 w-4" />{t('اختار الريحات', 'Pick scents')}</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Edits() {
  const { t } = useApp();
  const counts = (g) => PERFUMES.filter((p) => p.gender === g).length;
  const items = [
    ['/women', 'edit-women', t('حريمي', 'Women'), counts('حريمي'), t('ست ماسكة زجاجة عطر العنابي', 'Woman holding an AL-3NABBE bottle')],
    ['/men', 'edit-men', t('رجالي', 'Men'), counts('رجالي'), t('راجل ماسك زجاجة عطر العنابي', 'Man holding an AL-3NABBE bottle')],
    ['/unisex', 'band', t('للجنسين', 'Unisex'), counts('يونيسكس'), t('مجموعة زجاجات العنابي', 'A row of AL-3NABBE bottles')],
  ];
  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <p className="eyebrow">{t('على مزاجك', 'Your way')}</p>
      <h2 className="mb-5 text-4xl">{t('تختار منين؟', 'Where to start?')}</h2>
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        {items.map(([to, img, label, n, alt]) => (
          <Link key={to} to={to} className="group relative block overflow-hidden rounded-3xl">
            <img src={`/img/${img}.webp`} alt={alt} loading="lazy" width="600" height="750" className="aspect-[4/5] w-full object-cover transition duration-500 group-hover:scale-105" />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 text-white sm:p-5">
              <h3 className="text-2xl sm:text-3xl">{label}</h3>
              <p className="text-xs text-white/80 sm:text-sm">{n} {t('عطر', 'scents')}<span className="hidden sm:inline">{t(' · من 200 جنيه', ' · from EGP 200')}</span></p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

/* ---------- كارت العطر ---------- */
function SizePicker({ p, size, setSize }) {
  const { t } = useApp();
  return (
    <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={t('الحجم', 'Size')}>
      {SIZES.map((s) => (
        <button key={s} role="radio" aria-checked={size === s} onClick={() => setSize(s)}
          className={`min-h-[44px] rounded-xl border text-xs font-semibold leading-tight transition ${size === s ? 'border-wine bg-wine text-white' : 'border-cream-line hover:border-wine dark:border-ink-line'}`}>
          {s} {t('مل', 'ml')}<span className="block text-[11px] font-normal opacity-75">{p.prices[s]}</span>
        </button>
      ))}
    </div>
  );
}

function ProductCard({ p }) {
  const { t, lang, addItem } = useApp();
  const [size, setSize] = useState(30);
  return (
    <article className="card flex flex-col overflow-hidden">
      <Link to={`/p/${p.slug}`} className="block bg-white">
        <img src={p.img} alt={t(`زجاجة عطر ${p.name}`, `${p.latin} perfume bottle`)} loading="lazy" width="420" height="565" className="aspect-[4/5] w-full object-contain p-3" />
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex-1">
          <p className="text-xs muted">{lang === 'ar' ? `${p.family} · ${p.gender}` : `${EN.family[p.family]} · ${EN.gender[p.gender]}`}</p>
          <h3 className="text-2xl leading-snug"><Link to={`/p/${p.slug}`} className="hover:text-wine dark:hover:text-gold">{pName(p, lang)}</Link></h3>
          <p className="mt-1 line-clamp-2 text-sm muted">{pWhy(p, lang)}</p>
        </div>
        <SizePicker p={p} size={size} setSize={setSize} />
        <button onClick={() => addItem(p, size)} className="btn-wine w-full px-3" aria-label={t(`ضيف ${p.name} ${size} مل بـ ${p.prices[size]} جنيه`, `Add ${p.latin} ${size} ml for EGP ${p.prices[size]}`)}><Plus className="h-4 w-4" />{t('ضيف', 'Add')} · {p.prices[size]}</button>
      </div>
    </article>
  );
}

/* ---------- قايمة العطور ---------- */
function Catalog({ initialGender = 'all', heading = true }) {
  const { t, lang } = useApp();
  const [gender, setGender] = useState(initialGender);
  const [family, setFamily] = useState('all');
  const [q, setQ] = useState('');
  useEffect(() => setGender(initialGender), [initialGender]);
  const list = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return PERFUMES.filter((p) => (gender === 'all' || p.gender === gender)
      && (family === 'all' || p.family === family)
      && (!qq || [p.name, p.latin, p.tags, p.inspired || '', p.family].join(' ').toLowerCase().includes(qq)));
  }, [gender, family, q]);
  const genders = [['all', t('الكل', 'All')], ['رجالي', t('رجالي', 'Men')], ['حريمي', t('حريمي', 'Women')], ['يونيسكس', t('للجنسين', 'Unisex')]];
  const families = [['all', t('كل الريحات', 'All families')], ...['فريش', 'حلو', 'شرقي', 'خشبي'].map((f) => [f, lang === 'ar' ? f : EN.family[f]])];
  return (
    <div>
      {heading && <h2 className="mb-4 text-3xl">{t('كل العطور', 'All scents')} <span className="font-sans text-base muted">({list.length})</span></h2>}
      <div className="mb-5 space-y-3">
        <label className="relative block max-w-md">
          <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 muted ltr:left-4 rtl:right-4" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('دوّر باسم العطر أو ريحة زي «فانيليا»', 'Search by name or note, e.g. "vanilla"')} className="field ltr:pl-11 rtl:pr-11" />
        </label>
        <div className="no-scrollbar flex gap-2 overflow-x-auto">{genders.map(([v, l]) => <button key={v} onClick={() => setGender(v)} className={gender === v ? 'chip-on' : 'chip-off'}>{l}</button>)}</div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto">{families.map(([v, l]) => <button key={v} onClick={() => setFamily(v)} className={family === v ? 'chip-on' : 'chip-off'}>{l}</button>)}</div>
      </div>
      {list.length ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5 lg:grid-cols-4">{list.map((p) => <ProductCard key={p.slug} p={p} />)}</div>
      ) : <p className="py-10 text-center muted">{t('مفيش عطر بالمواصفات دي. جرّب كلمة تانية أو اسألنا على واتساب.', 'No match. Try another word or ask us on WhatsApp.')}</p>}
    </div>
  );
}

function Products() {
  const { t, lang } = useApp();
  const best = bySlug(BESTSELLER);
  return (
    <section id="products" className="mx-auto max-w-6xl scroll-mt-28 space-y-10 px-4 py-10">
      <div>
        <p className="eyebrow">{t('القايمة', 'The menu')}</p>
        <h2 className="text-4xl">{t('العطور', 'Scents')}</h2>
      </div>
      <div>
        <h3 className="mb-3 text-2xl">{t('الأكثر مبيعًا', 'Bestseller')}</h3>
        <div className="card grid overflow-hidden md:grid-cols-2">
          <Link to={`/p/${best.slug}`} className="bg-white"><img src={best.img} alt={t(`زجاجة عطر ${best.name}`, `${best.latin} bottle`)} loading="lazy" width="420" height="565" className="mx-auto aspect-[4/5] max-h-[420px] object-contain p-4" /></Link>
          <div className="flex flex-col justify-center gap-3 p-6">
            <h4 className="font-display text-4xl">{pName(best, lang)}</h4>
            <p className="muted">{pWhy(best, lang)}</p>
            <p className="text-sm muted">{t('من', 'From')} <b className="text-ink dark:text-cream">{minPrice(best)}</b> {t('جنيه', 'EGP')}</p>
            <Link to={`/p/${best.slug}`} className="btn-wine w-fit">{t('شوف التفاصيل', 'See details')}<ChevronLeft className="h-4 w-4 ltr:rotate-180" /></Link>
          </div>
        </div>
      </div>
      <div>
        <h3 className="mb-3 text-2xl">{t('الجديد', 'New arrivals')}</h3>
        <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
          {NEW_ARRIVALS.map(bySlug).map((p) => <div key={p.slug} className="w-[46%] shrink-0 snap-start sm:w-[30%] lg:w-[23%]"><ProductCard p={p} /></div>)}
        </div>
      </div>
      <Catalog />
    </section>
  );
}

function Reviews() {
  const { t } = useApp();
  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <p className="eyebrow">{t('آراء العملاء', 'Reviews')}</p>
      <h2 className="text-4xl">{t('كلامهم بعد ما جرّبوا', 'In their words')}</h2>
      <p className="mb-5 mt-1 text-sm muted">{t('رسايل وصلتنا على واتساب، بنفس كلامهم.', 'Messages we received on WhatsApp, unedited.')}</p>
      <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2" dir="rtl">
        {REVIEWS.map((r, i) => (
          <blockquote key={i} className="card w-[82%] shrink-0 snap-start p-5 text-[15px] leading-relaxed sm:w-[45%] lg:w-[31%]">
            <span className="mb-2 block font-display text-4xl leading-none text-wine dark:text-gold">”</span>{r}
          </blockquote>
        ))}
      </div>
    </section>
  );
}

function Story() {
  const { t } = useApp();
  return (
    <section id="story" className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 md:grid-cols-2">
      <img src="/img/band.webp" alt={t('زجاجات عطور العنابي', 'AL-3NABBE bottles')} loading="lazy" width="1200" height="619" className="w-full rounded-[2rem] object-cover" />
      <div className="space-y-4">
        <p className="eyebrow">{t('البراند', 'The brand')}</p>
        <h2 className="text-4xl">{t('من مصر، بتركيبة خاصة', 'Made in Egypt, our own blends')}</h2>
        <p className="muted leading-relaxed">{t('العنابي براند عطور مصري. التركيبات بتتعمل هنا في مصر من زيوت عطرية مركّزة، وبتتعبّى في إزازة زجاج بليبل البراند. كل عطر بيتعبّى على طلبك.', 'AL-3NABBE is an Egyptian perfume brand. Every blend is made here from concentrated oils and bottled to order under our label.')}</p>
        <dl className="grid grid-cols-3 gap-3 text-center">
          {[[29, t('عطر', 'scents')], [3, t('أحجام', 'sizes')], [2, t('محافظات توصيل', 'delivery areas')]].map(([n, l]) => (
            <div key={l} className="card p-4"><dt className="font-display text-4xl text-wine dark:text-gold">{n}</dt><dd className="text-sm muted">{l}</dd></div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function How() {
  const { t } = useApp();
  const steps = [
    [t('اختار العطر والحجم', 'Pick a scent and size'), t('اختار الحجم من الكارت ودوس «ضيف». هتفضل في نفس الصفحة وتكمّل تختار.', 'Choose a size on the card and tap Add. You stay on the page and keep browsing.')],
    [t('راجع طلبك', 'Review your order'), t('من زرار الشنطة فوق هتشوف العطور والإجمالي، وتكتب اسمك وعنوانك وطريقة الدفع.', 'Open the bag at the top to see items and total, then add your name, address and payment method.')],
    [t('ابعته على واتساب', 'Send it on WhatsApp'), t('الطلب بيتسجّل عندنا وبيتفتح لك واتساب برسالة جاهزة، نأكد معاك سعر التوصيل والميعاد.', 'Your order is saved and WhatsApp opens with a ready message; we confirm delivery fee and timing with you.')],
  ];
  return (
    <section id="how" className="mx-auto max-w-6xl px-4 py-10">
      <p className="eyebrow">{t('الطلب', 'Ordering')}</p>
      <h2 className="mb-5 text-4xl">{t('تلات خطوات', 'Three steps')}</h2>
      <ol className="grid gap-4 md:grid-cols-3">
        {steps.map(([h, d], i) => (
          <li key={i} className="card p-5"><span className="font-display text-4xl text-wine dark:text-gold">0{i + 1}</span><h3 className="mt-2 font-sans text-lg font-semibold">{h}</h3><p className="mt-1 text-sm muted">{d}</p></li>
        ))}
      </ol>
    </section>
  );
}

function DeliveryInfo() {
  const { t } = useApp();
  const rows = [
    [Truck, t('التوصيل', 'Delivery'), t('بنوصل للقاهرة والجيزة، وسعر التوصيل بنأكده معاك على واتساب قبل التجهيز.', 'We deliver in Cairo and Giza; we confirm the delivery fee with you on WhatsApp before preparing.')],
    [Clock, t('المدة', 'Timing'), t(`التجهيز والتوصيل بياخدوا ${STORE.deliveryDays}.`, 'Preparation and delivery take up to a week from your order.')],
    [Wallet, t('الدفع', 'Payment'), t('إنستاباي، أو اتصالات كاش، أو كاش عند الاستلام.', 'InstaPay, Etisalat Cash, or cash on delivery.')],
    [ShieldCheck, t('الاستبدال', 'Exchanges'), t('لو العطر وصلك فيه عيب أو الزجاجة مكسورة، ابعتلنا صورة على واتساب وهنبدّله.', 'If your perfume arrives defective or the bottle is broken, send us a photo on WhatsApp and we will replace it.')],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {rows.map(([I, h, d]) => (
        <div key={h} className="card flex gap-3 p-5"><I className="mt-1 h-5 w-5 shrink-0 text-wine dark:text-gold" /><div><h3 className="font-sans font-semibold">{h}</h3><p className="text-sm muted">{d}</p></div></div>
      ))}
    </div>
  );
}

function Delivery() {
  const { t } = useApp();
  return (
    <section id="delivery" className="mx-auto max-w-6xl px-4 py-10">
      <p className="eyebrow">{t('التوصيل والدفع', 'Delivery & payment')}</p>
      <h2 className="mb-5 text-4xl">{t('بنوصل إزاي وبتدفع إزاي', 'How we deliver and how you pay')}</h2>
      <DeliveryInfo />
    </section>
  );
}

/* ---------- صفحة العطر ---------- */
function ProductPage({ p }) {
  const { t, lang, addItem } = useApp();
  const [size, setSize] = useState(30);
  const similar = useMemo(() => PERFUMES.filter((x) => x.slug !== p.slug && x.family === p.family).sort((a, b) => (a.gender === p.gender ? -1 : 1) - (b.gender === p.gender ? -1 : 1)).slice(0, 4), [p]);
  useEffect(() => setMeta({
    title: t(`${p.name} — ${p.family} ${p.gender} | العنابي للعطور`, `${p.latin} — ${EN.family[p.family]} | AL-3NABBE`),
    description: t(`${p.name} عطر ${p.family} ${p.gender} من العنابي. ${p.why} 30 مل ${p.prices[30]} جنيه، 50 مل ${p.prices[50]}، 100 مل ${p.prices[100]}.`, `${p.latin}: ${pWhy(p, 'en')} 30 ml EGP ${p.prices[30]}.`),
    path: `/p/${p.slug}`,
    image: p.img,
    ld: {
      '@context': 'https://schema.org', '@type': 'Product', name: `${p.name} (${p.latin})`, image: STORE.siteUrl + p.img,
      description: p.why, brand: { '@type': 'Brand', name: 'العنابي' }, category: 'Perfume',
      offers: { '@type': 'AggregateOffer', priceCurrency: 'EGP', lowPrice: minPrice(p), highPrice: Math.max(...Object.values(p.prices)), offerCount: 3, availability: 'https://schema.org/InStock' },
    },
  }), [p, lang]);
  const tiers = p.notes ? [['top', t('المقدمة', 'Top')], ['heart', t('القلب', 'Heart')], ['base', t('القاعدة', 'Base')]].filter(([k]) => p.notes[k]?.length) : [];
  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <nav className="mb-4 text-sm muted" aria-label="breadcrumb"><Link to="/#products" className="hover:text-wine">{t('القايمة', 'Menu')}</Link> / <span>{pName(p, lang)}</span></nav>
      <div className="grid gap-8 md:grid-cols-2">
        <div className="card overflow-hidden bg-white md:sticky md:top-24 md:self-start" style={{ boxShadow: `0 30px 80px -40px ${p.tint}` }}>
          <img src={p.img} alt={t(`زجاجة عطر ${p.name}`, `${p.latin} perfume bottle`)} width="420" height="565" className="mx-auto aspect-[4/5] w-full max-w-md object-contain p-6" />
        </div>
        <div className="space-y-6">
          <div>
            <p className="eyebrow">{p.latin.toUpperCase()} · {lang === 'ar' ? p.family : EN.family[p.family]}</p>
            <h1 className="text-5xl md:text-6xl">{pName(p, lang)}</h1>
            <p className="mt-2 muted">{lang === 'ar' ? `${p.family} · ${p.gender} · مناسب لـ${p.occasions.join(' و')}` : `${EN.family[p.family]} · ${EN.gender[p.gender]} · ${p.occasions.map((o) => EN.occasion[o]).join(', ')}`}</p>
            {p.inspired && <p className="mt-1 text-sm">{t('مستوحى من', 'Inspired by')} <b>{p.inspired}</b></p>}
          </div>
          <div className="card space-y-4 p-5">
            <SizePicker p={p} size={size} setSize={setSize} />
            <button onClick={() => addItem(p, size)} className="btn-wine w-full text-base"><ShoppingBag className="h-5 w-5" />{t(`ضيفه لطلبك · ${p.prices[size]} جنيه`, `Add to order · EGP ${p.prices[size]}`)}</button>
            <a href={waLink(t(`عندي سؤال عن عطر ${p.name}`, `I have a question about ${p.latin}`))} target="_blank" rel="noopener" className="btn-ghost w-full"><MessageCircle className="h-4 w-4" />{t('اسأل عنه على واتساب', 'Ask on WhatsApp')}</a>
          </div>
          {tiers.length > 0 && (
            <div className="card divide-y divide-cream-line dark:divide-ink-line">
              {tiers.map(([k, label]) => (
                <div key={k} className="flex gap-4 p-4">
                  <span className="w-16 shrink-0 text-sm muted">{label}</span>
                  <div className="flex flex-wrap gap-1.5">{p.notes[k].map((x) => <span key={x} className="rounded-full border border-cream-line px-3 py-1 text-sm dark:border-ink-line">{lang === 'ar' ? x : noteEn(x)}</span>)}</div>
                </div>
              ))}
            </div>
          )}
          {lang === 'ar' && (
            <div className="space-y-4">
              <div><h2 className="text-2xl">مين يناسبه العطر ده؟</h2><p className="mt-1 muted leading-relaxed">{p.suits}</p></div>
              <div><h2 className="text-2xl">لو هدية</h2><p className="mt-1 muted leading-relaxed">{p.gift}</p></div>
            </div>
          )}
          {p.inspired && <p className="rounded-2xl bg-cream p-4 text-sm leading-relaxed dark:bg-ink-soft">{t(`شبه إيه؟ مستوحى من ${p.inspired}. دي تركيبة العنابي الخاصة، مش نسخة أصلية من البراند.`, `Inspired by ${p.inspired}. This is AL-3NABBE's own blend, not an original product of that brand.`)}</p>}
        </div>
      </div>
      <div className="mt-12"><DeliveryInfo /></div>
      {similar.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 text-3xl">{t('عطور تانية زيه', 'You may also like')}</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">{similar.map((x) => <ProductCard key={x.slug} p={x} />)}</div>
        </section>
      )}
    </div>
  );
}

function CatalogPage({ gender }) {
  const { t, lang } = useApp();
  const map = { men: 'رجالي', women: 'حريمي', unisex: 'يونيسكس' };
  const g = map[gender];
  const title = { men: t('عطور رجالي', "Men's scents"), women: t('عطور حريمي', "Women's scents"), unisex: t('عطور للجنسين', 'Unisex scents') }[gender];
  useEffect(() => setMeta({ title: `${title} | ${t('العنابي للعطور', 'AL-3NABBE')}`, description: t(`${title} من العنابي، تبدأ من 200 جنيه. توصيل داخل القاهرة والجيزة.`, `${title} from AL-3NABBE, from EGP 200.`), path: `/${gender}` }), [gender, lang]);
  return (
    <section className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="mb-6 text-5xl">{title}</h1>
      <Catalog initialGender={g} heading={false} />
    </section>
  );
}

/* ---------- السلة والطلب ---------- */
function itemInfo(i, lang) {
  if (i.offerId) {
    const o = OFFERS.find((x) => x.id === i.offerId);
    const sizes = o.id === 'gift' ? [50, 30] : null;
    const names = i.picks.map((s, k) => `${pName(bySlug(s), lang)}${sizes ? ` (${sizes[k]} ${lang === 'ar' ? 'مل' : 'ml'})` : ''}`);
    return { title: lang === 'ar' ? o.name : o.nameEn, sub: names.join(' · '), img: bySlug(i.picks[0])?.img };
  }
  const p = bySlug(i.slug);
  return { title: pName(p, lang), sub: lang === 'ar' ? `${i.size} مل` : `${i.size} ml`, img: p.img };
}

function CartDrawer({ onClose }) {
  const { t, lang, cart, setQty, setCart, profile, setProfile, setOrders, session, login, showToast, go } = useApp();
  const [form, setForm] = useState(() => { try { return { name: '', phone: '', zone: '', address: '', payment: '', notes: '', ...JSON.parse(localStorage.getItem('el3nabbe_customer') || '{}') }; } catch { return { name: '', phone: '', zone: '', address: '', payment: '', notes: '' }; } });
  const [errors, setErrors] = useState({});
  const [redeem, setRedeem] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (profile?.full_name && !form.name) setForm((f) => ({ ...f, name: profile.full_name })); }, [profile]);
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);

  const subtotal = cart.reduce((a, i) => a + i.price * i.qty, 0);
  const earned = Math.round(subtotal * POINT_RATE);
  const maxRedeem = profile ? Math.min(profile.points_balance || 0, Math.floor(subtotal / POINT_VALUE)) : 0;
  const discount = Math.min(redeem, maxRedeem) * POINT_VALUE;
  const total = Math.max(0, subtotal - discount);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const err = {};
    if (form.name.trim().length < 2) err.name = t('اكتب اسمك', 'Enter your name');
    if (!isEgMobile(form.phone)) err.phone = t('رقم موبايل مصري من 11 رقم يبدأ بـ 01', 'Egyptian mobile: 11 digits starting with 01');
    if (!form.zone) err.zone = t('اختار المحافظة', 'Choose an area');
    if (form.address.trim().length < 6) err.address = t('اكتب العنوان بالتفصيل', 'Enter your full address');
    if (!form.payment) err.payment = t('اختار طريقة الدفع', 'Choose a payment method');
    setErrors(err);
    if (Object.keys(err).length) return;

    // نفتح نافذة واتساب فورًا عشان الموبايل مايمنعهاش
    const win = window.open('', '_blank');
    setBusy(true);
    localStorage.setItem('el3nabbe_customer', JSON.stringify({ name: form.name, phone: form.phone, zone: form.zone, address: form.address, payment: form.payment }));
    const used = Math.min(redeem, maxRedeem);
    const items = cart.map((i) => {
      const info = itemInfo(i, 'ar');
      return i.offerId
        ? { offerId: i.offerId, nameAr: `${info.title}: ${info.sub}`, name: itemInfo(i, 'en').title, picks: i.picks, chosenSize: 'offer', qty: i.qty, price: i.price }
        : { slug: i.slug, nameAr: bySlug(i.slug).name, name: bySlug(i.slug).latin, chosenSize: `${i.size}ml`, qty: i.qty, price: i.price };
    });

    let orderRef = '';
    const address = `${form.zone} — ${form.address.trim()} | الدفع: ${form.payment}${form.notes ? ` | ملاحظات: ${form.notes}` : ''}`;
    if (supabase) {
      try {
        // الطريقة الآمنة: Supabase بيحسب الأسعار والنقاط (بعد تشغيل supabase/secure-orders.sql)
        const { data: res, error } = await supabase.rpc('place_order', {
          p_name: form.name.trim(), p_phone: cleanPhone(form.phone), p_address: address, p_items: items, p_points_used: used,
        });
        if (!error && res) {
          orderRef = String(res.id).slice(0, 8);
          setOrders((o) => [res, ...o]);
          if (profile) setProfile((p) => ({ ...p, points_balance: res.balance }));
        } else if (error && (error.code === 'PGRST202' || /function/i.test(error.message || ''))) {
          // الدالة لسه مش متضافة → الطريقة القديمة
          const { data } = await supabase.from('orders').insert([{
            user_id: profile?.id || null, customer_name: form.name.trim(), customer_phone: cleanPhone(form.phone),
            shipping_address: address, items, subtotal, discount, points_used: used, total, status: 'قيد التنفيذ',
          }]).select();
          if (data?.[0]) { orderRef = String(data[0].id).slice(0, 8); setOrders((o) => [data[0], ...o]); }
          if (profile) {
            const bal = (profile.points_balance || 0) - used + earned;
            await supabase.from('profiles').update({ points_balance: bal }).eq('id', profile.id);
            if (used > 0) await supabase.from('points_ledger').insert([{ user_id: profile.id, amount: -used, description: `استبدال نقاط لطلب بقيمة ${discount} جنيه` }]);
            setProfile((p) => ({ ...p, points_balance: bal }));
          }
        }
      } catch (_) { /* الطلب لسه هيتبعت على واتساب */ }
    }
    track('Lead', { value: total, items: cart.map((i) => i.slug || i.offerId) });

    const lines = items.map((i) => `• ${i.nameAr}${i.chosenSize !== 'offer' ? ` (${i.chosenSize.replace('ml', ' مل')})` : ''} × ${i.qty} = ${i.price * i.qty} جنيه`).join('\n');
    const msg = [
      `*طلب جديد — العنابي للعطور*${orderRef ? ` #${orderRef}` : ''}`, '',
      `الاسم: ${form.name.trim()}`, `الموبايل: ${cleanPhone(form.phone)}`, `المحافظة: ${form.zone}`, `العنوان: ${form.address.trim()}`, `الدفع: ${form.payment}`,
      form.notes ? `ملاحظات: ${form.notes}` : null, '', '*الطلب:*', lines, '',
      `الإجمالي: ${subtotal} جنيه`, discount ? `خصم النقاط: ${discount} جنيه` : null, `*المطلوب: ${total} جنيه + التوصيل*`,
    ].filter((x) => x !== null).join('\n');
    const url = waLink(msg);
    if (win) win.location.href = url; else window.location.href = url;
    setCart([]); setRedeem(0); setBusy(false); onClose();
    showToast(t('طلبك اتسجّل واتفتح واتساب. ابعت الرسالة عشان نأكد معاك.', 'Order saved and WhatsApp opened. Send the message so we can confirm.'));
  };

  const err = (k) => errors[k] && <p className="mt-1 text-xs text-wine-light">{errors[k]}</p>;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={onClose}>
      <aside role="dialog" aria-modal="true" aria-label={t('طلبك', 'Your order')} onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col bg-cream-soft dark:bg-ink">
        <div className="flex items-center justify-between border-b border-cream-line p-4 dark:border-ink-line">
          <h2 className="text-2xl">{t('طلبك', 'Your order')}</h2>
          <button onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full border border-cream-line dark:border-ink-line" aria-label={t('قفل', 'Close')}><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {cart.length === 0 ? (
            <div className="py-16 text-center muted">
              <ShoppingBag className="mx-auto mb-3 h-10 w-10 stroke-1" />
              <p>{t('لسه مفيش عطر في طلبك.', 'Your order is empty.')}</p>
              <button onClick={() => { onClose(); go('/#products'); }} className="btn-wine mt-4">{t('اختار من القايمة', 'Browse scents')}</button>
            </div>
          ) : (
            <>
              <ul className="space-y-2">
                {cart.map((i) => {
                  const info = itemInfo(i, lang);
                  return (
                    <li key={i.key} className="card flex items-center gap-3 p-3">
                      <img src={info.img} alt="" width="56" height="70" className="h-16 w-14 rounded-xl bg-white object-contain" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{info.title}</p>
                        <p className="truncate text-xs muted">{info.sub}</p>
                        <p className="text-sm">{fmt(i.price * i.qty, lang)}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button onClick={() => setQty(i.key, -1)} className="grid h-10 w-10 place-items-center rounded-full border border-cream-line dark:border-ink-line" aria-label={t('قلّل', 'Decrease')}><Minus className="h-4 w-4" /></button>
                        <span className="w-6 text-center font-semibold">{i.qty}</span>
                        <button onClick={() => setQty(i.key, 1)} className="grid h-10 w-10 place-items-center rounded-full border border-cream-line dark:border-ink-line" aria-label={t('زوّد', 'Increase')}><Plus className="h-4 w-4" /></button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {profile && maxRedeem >= 10 && (
                <div className="rounded-2xl bg-gold/15 p-4 text-sm">
                  <div className="mb-2 flex justify-between"><span>{t('استخدم نقاطك', 'Use your points')}</span><b>{Math.min(redeem, maxRedeem)} = {fmt(discount, lang)}</b></div>
                  <input type="range" min="0" max={maxRedeem} step="10" value={Math.min(redeem, maxRedeem)} onChange={(e) => setRedeem(Number(e.target.value))} className="w-full accent-wine" aria-label={t('النقاط المستخدمة', 'Points used')} />
                  <p className="mt-1 text-xs muted">{t('رصيدك', 'Balance')}: {profile.points_balance}</p>
                </div>
              )}
              {!session && supabase && (
                <button onClick={login} className="w-full rounded-2xl border border-dashed border-gold/60 p-3 text-sm"><Award className="mb-0.5 inline h-4 w-4 text-gold" /> {t(`سجّل دخول بجوجل واكسب ${earned} نقطة من الطلب ده`, `Sign in with Google to earn ${earned} points on this order`)}</button>
              )}

              <dl className="space-y-1.5 border-t border-cream-line pt-3 text-sm dark:border-ink-line">
                <div className="flex justify-between"><dt className="muted">{t('العطور', 'Items')}</dt><dd>{fmt(subtotal, lang)}</dd></div>
                {discount > 0 && <div className="flex justify-between text-emerald-600 dark:text-emerald-400"><dt>{t('خصم النقاط', 'Points discount')}</dt><dd>−{fmt(discount, lang)}</dd></div>}
                <div className="flex justify-between"><dt className="muted">{t('التوصيل', 'Delivery')}</dt><dd className="muted">{t('بنأكده معاك على واتساب', 'Confirmed on WhatsApp')}</dd></div>
                <div className="flex justify-between pt-1 text-lg font-semibold"><dt>{t('الإجمالي', 'Total')}</dt><dd>{fmt(total, lang)}</dd></div>
                {session && <p className="text-xs text-gold">+{earned} {t('نقطة هتتضاف لرصيدك', 'points will be added')}</p>}
              </dl>

              <form id="checkout" onSubmit={submit} noValidate className="space-y-3 border-t border-cream-line pt-4 dark:border-ink-line">
                <div><label className="mb-1 block text-sm" htmlFor="f-name">{t('الاسم', 'Name')}</label><input id="f-name" autoComplete="name" value={form.name} onChange={set('name')} className="field" />{err('name')}</div>
                <div><label className="mb-1 block text-sm" htmlFor="f-phone">{t('الموبايل (واتساب)', 'Mobile (WhatsApp)')}</label><input id="f-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="01xxxxxxxxx" dir="ltr" value={form.phone} onChange={set('phone')} className="field text-left" />{err('phone')}</div>
                <div><label className="mb-1 block text-sm" htmlFor="f-zone">{t('المحافظة', 'Area')}</label>
                  <select id="f-zone" value={form.zone} onChange={set('zone')} className="field"><option value="">{t('اختار', 'Choose')}</option>{STORE.zones.map((z) => <option key={z} value={z}>{z}</option>)}</select>{err('zone')}</div>
                <div><label className="mb-1 block text-sm" htmlFor="f-addr">{t('العنوان', 'Address')}</label><textarea id="f-addr" rows="2" autoComplete="street-address" placeholder={t('المنطقة، الشارع، العمارة، الدور', 'Area, street, building, floor')} value={form.address} onChange={set('address')} className="field py-3" />{err('address')}</div>
                <fieldset><legend className="mb-1 text-sm">{t('الدفع', 'Payment')}</legend>
                  <div className="flex flex-wrap gap-2">{STORE.payments.map((pm) => <button type="button" key={pm} onClick={() => setForm({ ...form, payment: pm })} className={form.payment === pm ? 'chip-on' : 'chip-off'}>{pm}</button>)}</div>{err('payment')}</fieldset>
                <div><label className="mb-1 block text-sm" htmlFor="f-notes">{t('ملاحظات (اختياري)', 'Notes (optional)')}</label><input id="f-notes" value={form.notes} onChange={set('notes')} className="field" /></div>
              </form>
            </>
          )}
        </div>
        {cart.length > 0 && (
          <div className="border-t border-cream-line p-4 dark:border-ink-line">
            <button form="checkout" type="submit" disabled={busy} className="btn w-full bg-[#1fa855] text-base text-white hover:brightness-110 disabled:opacity-60">
              <MessageCircle className="h-5 w-5" />{busy ? t('بنسجّل طلبك…', 'Saving…') : t(`ابعت الطلب على واتساب · ${total} جنيه`, `Send order on WhatsApp · EGP ${total}`)}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}

function OfferPicker({ offer, onClose }) {
  const { t, lang, addOffer } = useApp();
  const [picks, setPicks] = useState([]);
  const [q, setQ] = useState('');
  const list = PERFUMES.filter((p) => !q || [p.name, p.latin, p.tags].join(' ').toLowerCase().includes(q.toLowerCase()));
  const toggle = (slug) => setPicks((s) => (s.includes(slug) ? s.filter((x) => x !== slug) : s.length < offer.picks ? [...s, slug] : s));
  const label = offer.id === 'gift' ? [t('الـ 50 مل', 'The 50 ml'), t('الـ 30 مل', 'The 30 ml')] : null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-[2rem] bg-cream-soft dark:bg-ink sm:rounded-[2rem]">
        <div className="flex items-start justify-between gap-3 p-5">
          <div><h2 className="text-2xl">{lang === 'ar' ? offer.name : offer.nameEn}</h2><p className="text-sm muted">{t(`اختار ${offer.picks} ريحات`, `Pick ${offer.picks} scents`)} · {picks.length}/{offer.picks}{label && picks.length ? ` — ${picks.map((s, i) => `${label[i]}: ${pName(bySlug(s), lang)}`).join('، ')}` : ''}</p></div>
          <button onClick={onClose} className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-cream-line dark:border-ink-line" aria-label={t('قفل', 'Close')}><X className="h-5 w-5" /></button>
        </div>
        <div className="px-5"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('دوّر', 'Search')} className="field" /></div>
        <div className="grid flex-1 grid-cols-3 gap-2 overflow-y-auto p-5 sm:grid-cols-4">
          {list.map((p) => {
            const on = picks.includes(p.slug);
            return (
              <button key={p.slug} onClick={() => toggle(p.slug)} aria-pressed={on} className={`relative rounded-2xl border p-2 text-center text-sm transition ${on ? 'border-wine ring-2 ring-wine' : 'border-cream-line dark:border-ink-line'}`}>
                {on && <span className="absolute top-1.5 grid h-6 w-6 place-items-center rounded-full bg-wine text-xs text-white ltr:right-1.5 rtl:left-1.5">{picks.indexOf(p.slug) + 1}</span>}
                <img src={p.img} alt="" loading="lazy" width="420" height="565" className="mx-auto aspect-[4/5] w-full rounded-xl bg-white object-contain" />
                <span className="mt-1 block leading-tight">{pName(p, lang)}</span>
              </button>
            );
          })}
        </div>
        <div className="border-t border-cream-line p-4 dark:border-ink-line">
          <button disabled={picks.length !== offer.picks} onClick={() => addOffer(offer, picks)} className="btn-wine w-full disabled:opacity-50">
            {picks.length === offer.picks ? t(`ضيف العرض · ${offer.price} جنيه`, `Add offer · EGP ${offer.price}`) : t(`فاضل ${offer.picks - picks.length}`, `${offer.picks - picks.length} more to pick`)}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- المستكشف ---------- */
function QuizPage() {
  const { t, lang } = useApp();
  const [step, setStep] = useState(0);
  const [a, setA] = useState({});
  useEffect(() => setMeta({ title: t('ساعدني أختار عطر | العنابي', 'Scent finder | AL-3NABBE'), description: t('جاوب على 4 أسئلة وهنرشحلك أنسب عطر من 29 عطر العنابي.', 'Answer 4 questions and we will suggest the right AL-3NABBE scent.'), path: '/quiz' }), [lang]);
  const Q = [
    ['gender', t('العطر لمين؟', 'Who is it for?'), [['رجالي', t('رجالي', 'Men')], ['حريمي', t('حريمي', 'Women')], ['any', t('مش فارقة', 'Either')]]],
    ['occasion', t('هتلبسه فين أكتر؟', 'Where will you wear it most?'), [['day', t('الشغل وكل يوم', 'Work & everyday')], ['سهرة', t('السهرات', 'Evenings')], ['فرح', t('الأفراح والمناسبات', 'Weddings & events')]]],
    ['family', t('بتحب ريحة إيه؟', 'Which scent style?'), [['فريش', t('فريش ومنعش', 'Fresh')], ['حلو', t('حلو وفانيليا', 'Sweet & vanilla')], ['شرقي', t('شرقي وعود وخشب', 'Oriental, oud & woods')]]],
    ['weight', t('تقيل ولا خفيف؟', 'Light or heavy?'), [[1, t('خفيف — للصيف', 'Light — summer')], [2, t('وسط', 'Medium')], [3, t('تقيل — للشتا', 'Heavy — winter')]]],
  ];
  const results = useMemo(() => {
    if (step < Q.length) return [];
    return PERFUMES.map((p) => {
      let s = 0;
      if (a.gender === 'any' || p.gender === a.gender) s += 4; else if (p.gender === 'يونيسكس') s += 3; else s -= 10;
      if (a.occasion === 'day' ? p.occasions.some((o) => o === 'دوام' || o === 'كل يوم') : p.occasions.includes(a.occasion)) s += 2;
      if (p.family === a.family || (a.family === 'شرقي' && p.family === 'خشبي')) s += 3;
      s -= Math.abs(p.weight - a.weight);
      return [s, p];
    }).sort((x, y) => y[0] - x[0]).slice(0, 3).map(([, p]) => p);
  }, [step]);
  const answer = (k, v) => { setA({ ...a, [k]: v }); setStep(step + 1); };
  return (
    <section className="mx-auto max-w-3xl px-4 py-10">
      <p className="eyebrow">{t('المستكشف', 'Scent finder')}</p>
      <h1 className="mb-6 text-5xl">{t('ساعدني أختار', 'Help me choose')}</h1>
      {step < Q.length ? (
        <div className="card p-6">
          <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-cream-line dark:bg-ink-line"><div className="h-full bg-wine transition-all" style={{ width: `${(step / Q.length) * 100}%` }} /></div>
          <p className="text-sm muted">{step + 1} / {Q.length}</p>
          <h2 className="mb-4 text-3xl">{Q[step][1]}</h2>
          <div className="grid gap-2">{Q[step][2].map(([v, l]) => <button key={v} onClick={() => answer(Q[step][0], v)} className="min-h-[52px] rounded-2xl border border-cream-line px-4 text-start transition hover:border-wine dark:border-ink-line">{l}</button>)}</div>
          {step > 0 && <button onClick={() => setStep(step - 1)} className="mt-4 min-h-[44px] text-sm muted">{t('رجوع', 'Back')}</button>}
        </div>
      ) : (
        <div className="space-y-5">
          <p className="flex items-center gap-2 text-lg"><Sparkles className="h-5 w-5 text-gold" />{t('دول الأنسب ليك:', 'Your best matches:')}</p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">{results.map((p) => <ProductCard key={p.slug} p={p} />)}</div>
          <button onClick={() => { setStep(0); setA({}); }} className="btn-ghost"><RefreshCw className="h-4 w-4" />{t('جرّب تاني', 'Start over')}</button>
        </div>
      )}
    </section>
  );
}

/* ---------- طلباتي والنقاط ---------- */
function OrdersPage() {
  const { t, lang, orders, session, login, cart, setCartOpen } = useApp();
  useEffect(() => setMeta({ title: t('طلباتي | العنابي', 'My orders | AL-3NABBE'), description: t('تابع طلباتك من العنابي للعطور.', 'Track your AL-3NABBE orders.'), path: '/orders' }), [lang]);
  return (
    <section className="mx-auto max-w-3xl space-y-5 px-4 py-10">
      <h1 className="text-5xl">{t('طلباتي', 'My orders')}</h1>
      {cart.length > 0 && <button onClick={() => setCartOpen(true)} className="card flex w-full items-center justify-between p-4 text-start"><span><Clock className="mb-0.5 inline h-4 w-4 text-gold" /> {t(`عندك ${cart.length} حاجة في الطلب لسه ماتبعتتش`, `${cart.length} item(s) not sent yet`)}</span><span className="text-wine dark:text-gold">{t('كمّل', 'Continue')}</span></button>}
      {!session ? (
        <div className="card p-6 text-center"><Package className="mx-auto mb-2 h-8 w-8 text-gold" /><p className="mb-4 muted">{t('سجّل دخول بجوجل عشان تشوف طلباتك القديمة وحالتها.', 'Sign in with Google to see your past orders.')}</p><button onClick={login} className="btn-wine">{t('دخول بجوجل', 'Sign in with Google')}</button></div>
      ) : orders.length === 0 ? (
        <p className="py-10 text-center muted">{t('لسه مفيش طلبات.', 'No orders yet.')}</p>
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id} className="card space-y-2 p-5">
              <div className="flex items-center justify-between"><span className="text-sm muted">{new Date(o.created_at).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB')}</span><span className="rounded-full bg-wine/10 px-3 py-1 text-xs font-semibold text-wine dark:text-gold">{o.status || 'قيد التنفيذ'}</span></div>
              <ul className="text-sm">{o.items?.map((it, k) => <li key={k} className="flex justify-between gap-2"><span>• {lang === 'ar' ? it.nameAr : it.name || it.nameAr} {it.chosenSize && it.chosenSize !== 'offer' ? `(${it.chosenSize})` : ''} × {it.qty}</span><span className="muted">{it.price * it.qty}</span></li>)}</ul>
              <p className="font-semibold">{fmt(o.total, lang)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RewardsPage() {
  const { t, lang, session, profile, login, go } = useApp();
  useEffect(() => setMeta({ title: t('نقاط العنابي', 'AL-3NABBE points'), description: t('اكسب نقاط مع كل طلب واستخدمها خصم على طلباتك الجاية.', 'Earn points on every order and use them as a discount.'), path: '/rewards' }), [lang]);
  return (
    <section className="mx-auto max-w-3xl space-y-5 px-4 py-10">
      <h1 className="text-5xl">{t('النقاط', 'Points')}</h1>
      <div className="card grid gap-3 p-5 text-sm sm:grid-cols-2">
        <p><b>{t('بتكسب إزاي؟', 'How you earn')}</b><br /><span className="muted">{t('١٠٪ من قيمة كل طلب بتتحول نقاط.', '10% of every order becomes points.')}</span></p>
        <p><b>{t('بتستخدمها إزاي؟', 'How you use them')}</b><br /><span className="muted">{t('كل نقطة بنص جنيه خصم، من شاشة الطلب.', 'Each point is EGP 0.5 off, right in your order.')}</span></p>
      </div>
      {!session ? (
        <div className="card p-6 text-center"><Award className="mx-auto mb-2 h-8 w-8 text-gold" /><p className="mb-4 muted">{t('سجّل دخولك بجوجل عشان تبدأ تجمع نقاط.', 'Sign in with Google to start collecting points.')}</p><button onClick={login} className="btn-wine">{t('دخول بجوجل', 'Sign in with Google')}</button></div>
      ) : (
        <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
          <div className="flex items-center gap-3">
            {profile?.avatar_url && <img src={profile.avatar_url} alt="" width="48" height="48" className="h-12 w-12 rounded-full" referrerPolicy="no-referrer" />}
            <div><p className="font-semibold">{profile?.full_name}</p><p className="text-sm muted">{t('رصيدك', 'Balance')}: <b className="font-display text-3xl text-wine dark:text-gold">{profile?.points_balance || 0}</b> = {fmt((profile?.points_balance || 0) * POINT_VALUE, lang)}</p></div>
          </div>
          <button onClick={() => go('/#products')} className="btn-wine">{t('استخدمها في طلب', 'Use them')}</button>
        </div>
      )}
    </section>
  );
}

function NotFound() {
  const { t } = useApp();
  useEffect(() => setMeta({ title: t('الصفحة مش موجودة | العنابي', 'Not found | AL-3NABBE'), description: '', path: window.location.pathname }), []);
  return <section className="mx-auto max-w-xl px-4 py-20 text-center"><h1 className="text-5xl">{t('الصفحة دي مش موجودة', 'Page not found')}</h1><Link to="/" className="btn-wine mt-6">{t('ارجع للرئيسية', 'Back home')}</Link></section>;
}

/* ---------- الفوتر ---------- */
function Footer() {
  const { t } = useApp();
  return (
    <footer className="mt-10 border-t border-cream-line py-10 dark:border-ink-line">
      <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-6 px-4">
        <div><p className="font-display text-3xl">{t('العنابي للعطور', 'AL-3NABBE')}</p><p className="text-sm muted">AL-3NABBÉ · {t('عطور مصرية بتركيبة خاصة', 'Egyptian house blends')}</p></div>
        <div className="flex flex-wrap gap-2">
          <a href={waLink()} target="_blank" rel="noopener" className="btn-ghost"><MessageCircle className="h-4 w-4" /><span dir="ltr">{STORE.whatsappDisplay}</span></a>
          <a href={`https://www.instagram.com/${STORE.instagram}`} target="_blank" rel="noopener" className="btn-ghost"><Instagram className="h-4 w-4" />{STORE.instagram}</a>
        </div>
      </div>
      <p className="mx-auto mt-6 max-w-6xl px-4 text-xs muted">© {new Date().getFullYear()} {t('العنابي. أسماء البراندات المذكورة للتوضيح بس، وعطورنا تركيبات خاصة مستوحاة منها ومش منتجات أصلية.', 'AL-3NABBE. Brand names are for reference only; our scents are original blends inspired by them.')}</p>
    </footer>
  );
}
