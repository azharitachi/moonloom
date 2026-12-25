import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { posApi } from '../api/posApi.js';
import Callout from '../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import PosRx from '../components/pos/PosRx.jsx';
import PosPay from '../components/pos/PosPay.jsx';
import PosSales from '../components/pos/PosSales.jsx';
import { CloseShift, OpenShift } from '../components/pos/PosShift.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { Spinner } from '../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { useAuth } from '../../shared/context/AuthContext.jsx';
import { useAccountArea } from '../../shared/hooks/useAccountArea.js';
import { formatPrice } from '../../shared/lib/format.js';
import '../components/pos/pos.css';
import { staffRedirect } from '../../shared/lib/roleHome.js';
import { imgOf, newId, optText } from '../components/pos/posHelpers.js';
import PosDone from '../components/pos/PosDone.jsx';
import PosHolds from '../components/pos/PosHolds.jsx';
import PosExtras from '../components/pos/PosExtras.jsx';
import PosDiscount from '../components/pos/PosDiscount.jsx';
import PosVariantPick from '../components/pos/PosVariantPick.jsx';
import PosCart from '../components/pos/PosCart.jsx';
import PosCatalog from '../components/pos/PosCatalog.jsx';
import PosHeader from '../components/pos/PosHeader.jsx';

const looksLikeCode = (code) => /^[A-Za-z0-9][A-Za-z0-9\-_./+]{2,47}$/.test(code);

// The till. A cashier lands here and nowhere else: no store menu, no admin, no other branch.
export default function PosApp() {
  useAccountArea(); // the admin's layout, in the store's own colours and fonts
  const { user, loading, logout } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [me, setMe] = useState(null);
  const [fatal, setFatal] = useState('');
  const [paper, setPaper] = useState('80mm');
  const loadMe = useCallback(
    () =>
      posApi
        .me()
        .then((match) => {
          setMe(match);
          setPaper((previousPaper) => (me ? previousPaper : match.settings.paper));
        })
        .catch((error) => setFatal(error.message)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => {
    if (user?.role === 'cashier') loadMe();
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // cart
  const [cart, setCart] = useState([]); // [{ variantId, name, option, price, qty, stock }]
  const [discount, setDiscount] = useState({ type: 'percent', value: '' });
  const [coupon, setCoupon] = useState('');
  const [customer, setCustomer] = useState({ name: '', phone: '' });
  const [points, setPoints] = useState(''); // loyalty points the customer wants to use
  const [lp, setLp] = useState(null); // loyalty lookup of the customer's phone number
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState('');
  const clientId = useRef(newId());
  // search
  const [query, setQuery] = useState('');
  const [items, setItems] = useState([]);
  const [cats, setCats] = useState([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const more = useRef(null);
  const [notFound, setNotFound] = useState('');
  // panels
  const [pay, setPay] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const [done, setDone] = useState(null);
  const [sales, setSales] = useState(false);
  const [closing, setClosing] = useState(false);
  const [holds, setHolds] = useState(null);
  const [holdCount, setHoldCount] = useState(0);
  const [extras, setExtras] = useState(false);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [cat, setCat] = useState('');
  const [rx, setRx] = useState(null); // the prescription chosen for this sale: { id, patient_name, doctor_name, status }
  const [rxOpen, setRxOpen] = useState(false);
  const [rxForced, setRxForced] = useState(false); // the server said a prescription is needed (e.g. while a discount was waiting for approval)
  const [pick, setPick] = useState(null); // a product with several sizes / colours
  const [cartOpen, setCartOpen] = useState(false);

  const shiftOpen = !!me?.shift;
  // keyboard: "/" or F2 search, F4 discount, F8 pay
  const keys = useRef({});
  const focusSearch = () =>
    setTimeout(() => document.querySelector('[data-testid=pos-search]')?.focus(), 80);

  useEffect(() => {
    if (shiftOpen)
      posApi
        .holds()
        .then((result) => setHoldCount(result.items.length))
        .catch(() => {});
  }, [shiftOpen, done, holds]);
  // The item list follows the search box and the category chips. It is paged: 24 products at a time, the next page loads as you scroll
  // (or with the "Show more" button), so a big catalogue stays quick and every item is still reachable.
  useEffect(() => {
    if (!shiftOpen) return undefined;
    let live = true;
    const currentSetTimeout = setTimeout(
      () =>
        posApi
          .items(query.trim(), { category: cat, page: 0 })
          .then((result) => {
            if (!live) return;
            setItems(result.items);
            setPage(0);
            setHasMore(!!result.has_more);
            setCats(result.categories || []);
          })
          .catch(() => {}),
      180,
    );
    return () => {
      live = false;
      clearTimeout(currentSetTimeout);
    };
  }, [query, cat, shiftOpen, done]);
  const loadMore = useCallback(() => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    posApi
      .items(query.trim(), { category: cat, page: page + 1 })
      .then((result) => {
        setItems((cur) => {
          const seen = new Set(cur.map((item) => item.variant_id));
          return [...cur, ...result.items.filter((item) => !seen.has(item.variant_id))];
        });
        setPage(page + 1);
        setHasMore(!!result.has_more);
      })
      .catch(() => {})
      .finally(() => setLoadingMore(false));
  }, [loadingMore, hasMore, query, cat, page]);
  useEffect(() => {
    const el = more.current;
    if (!el || !hasMore || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([error]) => error.isIntersecting && loadMore(), {
      rootMargin: '200px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadMore, items.length]);

  const discountBody = () =>
    Number(discount.value) > 0
      ? { type: discount.type, value: Math.floor(Number(discount.value)) }
      : undefined;
  const body = (extra = {}) => ({
    items: cart.map((item) => ({ variantId: item.variantId, qty: item.qty })),
    discount: discountBody(),
    couponCode: coupon.trim() || undefined,
    customer: customer.phone.trim()
      ? { name: customer.name.trim(), phone: customer.phone.trim() }
      : undefined,
    points: Number(points) > 0 ? Math.floor(Number(points)) : undefined,
    ...extra,
  });

  // the customer's points, looked up by phone number
  useEffect(() => {
    const phone = customer.phone.trim();
    if (phone.replace(/\D/g, '').length < 7) {
      setLp(null);
      setPoints('');
      return undefined;
    }
    let live = true;
    const currentSetTimeout = setTimeout(
      () =>
        posApi
          .loyalty(phone)
          .then((result) => live && setLp(result.enabled ? result : null))
          .catch(() => live && setLp(null)),
      300,
    );
    return () => {
      live = false;
      clearTimeout(currentSetTimeout);
    };
  }, [customer.phone]);

  // price the cart on the server whenever it changes
  useEffect(() => {
    if (!cart.length || !shiftOpen) {
      setQuote(null);
      setQuoteError('');
      return undefined;
    }
    let live = true;
    const currentSetTimeout = setTimeout(
      () =>
        posApi
          .quote(body())
          .then((response) => {
            if (live) {
              setQuote(response);
              setQuoteError(
                response.ok ? '' : response.details?.code === 'needs_manager' ? '' : response.error,
              );
            }
          })
          .catch((error) => {
            if (live) {
              setQuote(null);
              setQuoteError(error.message);
            }
          }),
      150,
    );
    return () => {
      live = false;
      clearTimeout(currentSetTimeout);
    };
  }, [cart, discount, coupon, shiftOpen, customer.phone, points]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (it) => {
    if (it.stock <= 0) {
      toast(`${it.name} is out of stock at this branch`);
      return;
    }
    toast(`Added ${it.name}${optText(it) ? ` (${optText(it)})` : ''}`);
    setCart((previousCart) => {
      const at = previousCart.findIndex((item) => item.variantId === it.variant_id);
      if (at < 0)
        return [
          ...previousCart,
          {
            variantId: it.variant_id,
            name: it.name,
            option: optText(it),
            price: it.price,
            qty: 1,
            stock: it.stock,
            image: imgOf(it.image),
          },
        ];
      const list = [...previousCart];
      list[at] = { ...list[at], qty: Math.min(list[at].qty + 1, 1000) };
      return list;
    });
  };
  const setQty = (id, qty) =>
    setCart((previousCart) =>
      previousCart.flatMap((item) =>
        item.variantId !== id ? [item] : qty <= 0 ? [] : [{ ...item, qty: Math.min(1000, qty) }],
      ),
    );

  // Enter in the search box: a scanner "types" the code and presses Enter
  const onEnter = async () => {
    const code = query.trim();
    if (!code) return;
    setNotFound('');
    if (looksLikeCode(code)) {
      try {
        const barcode = await posApi.barcode(code);
        add(barcode.item);
        setQuery('');
        return;
      } catch (error) {
        if (error.status && error.status !== 404) {
          toast(error.message);
          return;
        }
      }
    }
    const result = await posApi.items(code).catch(() => ({ items: [] }));
    const exact = result.items.filter((item) => item.sku?.toLowerCase() === code.toLowerCase());
    if (exact.length === 1) {
      add(exact[0]);
      setQuery('');
    } else if (result.items.length === 1) {
      add(result.items[0]);
      setQuery('');
    } else if (!result.items.length) setNotFound(code);
  };

  const reset = () => {
    setCart([]);
    setDiscount({ type: 'percent', value: '' });
    setCoupon('');
    setCustomer({ name: '', phone: '' });
    setPoints('');
    setQuote(null);
    setQuoteError('');
    setNotFound('');
    setQuery('');
    clientId.current = newId();
    setPayError('');
    setRx(null);
    setRxForced(false);
  };

  const needsPin = quote && !quote.ok && quote.details?.code === 'needs_manager';
  const total = quote?.ok ? quote.total : 0;
  const rxNeeded = !!quote?.rx_required || rxForced;
  const rxPin = rxNeeded && rx?.status === 'pending';
  const canPay = cart.length > 0 && (quote?.ok || needsPin) && !quoteError && (!rxNeeded || !!rx);

  const complete = async ({ payments, managerPin }) => {
    setPaying(true);
    setPayError('');
    try {
      const sale = await posApi.sale(
        body({
          clientId: clientId.current,
          payments,
          managerPin,
          prescriptionId: rxNeeded && rx ? rx.id : undefined,
          customer:
            customer.name || customer.phone
              ? { name: customer.name.trim(), phone: customer.phone.trim() }
              : undefined,
        }),
      );
      setPay(false);
      setCartOpen(false);
      setDone(sale.receipt);
      reset();
      loadMe();
    } catch (error) {
      if (error.details?.code === 'short_stock') {
        setPay(false);
        toast(error.message);
      } else if (error.details?.code === 'rx_required') {
        setRxForced(true);
        setPay(false);
        setRxOpen(true);
        toast(error.message);
      } else setPayError(error.message);
    } finally {
      setPaying(false);
    }
  };

  const openHolds = async () => {
    try {
      const currentItems = (await posApi.holds()).items;
      setHolds(currentItems);
      setHoldCount(currentItems.length);
    } catch (error) {
      toast(error.message);
    }
  };
  const holdNow = async () => {
    try {
      await posApi.hold({
        items: cart.map((item) => ({ variantId: item.variantId, qty: item.qty })),
        discount: discountBody(),
        couponCode: coupon.trim() || undefined,
        customer,
        label: customer.name || undefined,
      });
      reset();
      toast('Cart put on hold');
      focusSearch();
    } catch (error) {
      toast(error.message);
    }
  };
  const resume = async (id) => {
    if (
      cart.length &&
      !(await confirm({
        title: 'Replace the current cart?',
        text: 'The items in the cart now will be removed.',
        confirmLabel: 'Replace',
        danger: true,
      }))
    )
      return;
    try {
      const { cart: item, lines: now } = await posApi.resume(id);
      const byId = new Map(now.map((entry) => [entry.variant_id, entry]));
      const lines = [];
      for (const entry of item.items || []) {
        const it = byId.get(entry.variantId);
        if (it)
          lines.push({
            variantId: entry.variantId,
            name: it.name,
            option: optText(it),
            price: it.price,
            qty: entry.qty,
            stock: it.stock,
            image: imgOf(it.image),
          });
        else toast('One item on that cart is no longer sold');
      }
      reset();
      setCart(lines);
      if (item.discount?.value)
        setDiscount({ type: item.discount.type, value: String(item.discount.value) });
      setCoupon(item.couponCode || '');
      setCustomer({ name: item.customer?.name || '', phone: item.customer?.phone || '' });
      setHolds(null);
    } catch (error) {
      toast(error.message);
      openHolds();
    }
  };

  keys.current = { discount: () => setDiscountOpen(true), pay: null, canPay: false };
  useEffect(() => {
    if (!shiftOpen) return undefined;
    const onKey = (event) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
      if (event.key === 'F2' || (event.key === '/' && !typing)) {
        event.preventDefault();
        focusSearch();
      } else if (event.key === 'F4') {
        event.preventDefault();
        keys.current.discount();
      } else if (event.key === 'F8') {
        event.preventDefault();
        document.querySelector('[data-testid=pos-pay]:not(:disabled)')?.click();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shiftOpen]);

  if (loading) return <Spinner />;
  const away = staffRedirect(user, 'cashier', '/pos');
  if (away) return <Navigate to={away} replace />;
  if (fatal)
    return (
      <div style={{ maxWidth: 480, margin: '10vh auto', padding: 16 }}>
        <Callout tone="danger" title="The till is not available">
          {fatal}
        </Callout>
        <Button variant="ghost" onClick={logout} style={{ marginTop: 12 }}>
          Log out
        </Button>
      </div>
    );
  if (!me) return <Spinner />;
  if (!shiftOpen)
    return (
      <OpenShift
        branch={me.branch}
        onOpened={() => {
          loadMe();
          focusSearch();
        }}
        onLogout={logout}
      />
    );

  const sh = me.shift;
  const inCart = new Map(cart.map((item) => [item.variantId, item.qty]));
  const products = [];
  for (const it of items) {
    let group = products.find((product) => product.product_id === it.product_id);
    if (!group) {
      group = { product_id: it.product_id, name: it.name, image: imgOf(it.image), variants: [] };
      products.push(group);
    }
    group.variants.push(it);
  }
  const count = cart.reduce((currentTotal, item) => currentTotal + item.qty, 0);
  const tap = (group) => {
    setNotFound('');
    if (group.variants.length === 1) add(group.variants[0]);
    else setPick(group);
  };
  return (
    <div className={`pos${cartOpen ? ' cart-open' : ''}`} data-testid="pos">
      <PosHeader
        holdCount={holdCount}
        logout={logout}
        me={me}
        openHolds={openHolds}
        setClosing={setClosing}
        setSales={setSales}
        sh={sh}
      />

      <PosCatalog
        cat={cat}
        cats={cats}
        focusSearch={focusSearch}
        hasMore={hasMore}
        inCart={inCart}
        loadMore={loadMore}
        loadingMore={loadingMore}
        more={more}
        notFound={notFound}
        onEnter={onEnter}
        products={products}
        q={query}
        setCat={setCat}
        setNotFound={setNotFound}
        setQ={setQuery}
        tap={tap}
      />

      <PosCart
        canPay={canPay}
        cart={cart}
        confirm={confirm}
        count={count}
        coupon={coupon}
        discount={discount}
        focusSearch={focusSearch}
        holdNow={holdNow}
        needsPin={needsPin}
        quote={quote}
        quoteError={quoteError}
        reset={reset}
        rx={rx}
        rxNeeded={rxNeeded}
        setCartOpen={setCartOpen}
        setDiscountOpen={setDiscountOpen}
        setExtras={setExtras}
        customer={customer}
        setPay={setPay}
        setPayError={setPayError}
        setQty={setQty}
        setRxOpen={setRxOpen}
        total={total}
      />

      <div className="pos-bar">
        <button disabled={!cart.length} onClick={() => setCartOpen(true)} data-testid="open-cart">
          <span>
            {count} item{count === 1 ? '' : 's'} in cart
          </span>
          <span>{formatPrice(total)} ›</span>
        </button>
      </div>

      <PosVariantPick add={add} focusSearch={focusSearch} pick={pick} setPick={setPick} />

      <PosRx
        open={rxOpen}
        onClose={() => setRxOpen(false)}
        products={quote?.rx_products}
        onPick={(value) => {
          setRx(value);
          setRxOpen(false);
        }}
      />
      <PosPay
        key={String(pay)}
        open={pay}
        onClose={() => setPay(false)}
        total={total}
        needsPin={!!needsPin || rxPin}
        pinText={
          rxPin && !needsPin
            ? 'This prescription is a new photo. The pharmacist on duty checks it, then the manager types their PIN.'
            : undefined
        }
        busy={paying}
        error={payError}
        onPay={complete}
      />

      <PosExtras
        coupon={coupon}
        customer={customer}
        extras={extras}
        focusSearch={focusSearch}
        lp={lp}
        points={points}
        quote={quote}
        setCoupon={setCoupon}
        setCustomer={setCustomer}
        setExtras={setExtras}
        setPoints={setPoints}
      />
      <PosDiscount
        discount={discount}
        focusSearch={focusSearch}
        me={me}
        onClose={() => setDiscountOpen(false)}
        open={discountOpen}
        quote={quote}
        setDiscount={setDiscount}
      />

      <PosHolds
        holds={holds}
        openHolds={openHolds}
        resume={resume}
        setHolds={setHolds}
        toast={toast}
      />

      <PosDone
        done={done}
        focusSearch={focusSearch}
        paper={paper}
        setDone={setDone}
        setPaper={setPaper}
      />

      <PosSales
        open={sales}
        onClose={() => setSales(false)}
        me={me}
        paper={paper}
        setPaper={setPaper}
        onChanged={loadMe}
      />
      <CloseShift
        open={closing}
        onClose={() => setClosing(false)}
        onClosed={() => {
          setClosing(false);
          reset();
          loadMe();
        }}
      />
    </div>
  );
}
