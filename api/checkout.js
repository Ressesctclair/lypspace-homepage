const Stripe = require('stripe');
const { Resend } = require('resend');

const FROM_EMAIL = process.env.FROM_EMAIL || 'onboarding@resend.dev';
const MEMBER_COUPON_ID = 'member-15pct-off';
const ADMIN_VARIANT_PREFIX = 'admin_variant_prices:';

module.exports = async (req, res) => {
  req.query = req.query || {};
  const { getSupabase } = require('./_lib/supabase');

  // ── Product overrides (GET, public) ────────────────────────────
  if (req.method === 'GET' && req.query.action === 'inventory') {
    const supabase = getSupabase();
    const [{ data }, { data: customData }] = await Promise.all([
      supabase.from('product_overrides').select('*'),
      supabase.from('custom_products').select('handle, sale_price'),
    ]);
    const map = {};
    (data || []).forEach(r => { map[r.handle] = r; });
    (customData || []).forEach(r => { if (!map[r.handle]) map[r.handle] = r; });
    // Explicit pricing requests include stored catalog combination prices.
    if (req.query.pricing === '1' || (req.query.pw && req.query.pw === process.env.ADMIN_PASSWORD)) {
      const { data: saved, error } = await supabase.from('site_settings')
        .select('key,value').like('key', ADMIN_VARIANT_PREFIX + '%');
      if (error) return res.status(500).json({ error: 'Could not load variant prices' });
      for (const row of saved || []) {
        if (!row.key.startsWith(ADMIN_VARIANT_PREFIX)) continue;
        const handle = row.key.slice(ADMIN_VARIANT_PREFIX.length);
        if (!Object.hasOwn(map, handle)) map[handle] = { handle };
        try {
          const variants = JSON.parse(row.value);
          if (!Array.isArray(variants)) throw new Error('Invalid variants');
          map[handle].admin_variants = variants;
        } catch {
          return res.status(500).json({ error: 'Could not read saved variant prices' });
        }
      }
    }
    return res.status(200).json({ inventory: map });
  }

  // ── Admin orders list (GET, admin) ───────────────────────────
  if (req.method === 'GET' && req.query.action === 'admin-orders') {
    if (req.query.password !== process.env.ADMIN_PASSWORD)
      return res.status(401).json({ error: 'Unauthorized' });

    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
    const supabase = getSupabase();

    const [{ data: orderLinks }, { data: shipmentRows }] = await Promise.all([
      supabase.from('order_links').select('stripe_session_id, customer_email'),
      supabase.from('shipments').select('stripe_session_id, carrier, tracking_number'),
    ]);

    const shipmentMap = {};
    (shipmentRows || []).forEach(s => { shipmentMap[s.stripe_session_id] = s; });

    const orders = await Promise.all(
      (orderLinks || []).map(async ({ stripe_session_id, customer_email }) => {
        const shipment = shipmentMap[stripe_session_id] || null;
        try {
          const session = await stripe.checkout.sessions.retrieve(stripe_session_id, {
            expand: ['line_items'],
          });
          let coupon = null;
          if (session.metadata?.coupon_code) {
            coupon = session.metadata.coupon_code;
          } else if (session.discounts?.some(d => d.coupon === MEMBER_COUPON_ID)) {
            coupon = 'Member discount (15%)';
          }
          return {
            session_id: stripe_session_id,
            date: new Date(session.created * 1000).toISOString(),
            customer_email,
            amount: session.amount_total,
            currency: session.currency,
            items: (session.line_items?.data || []).map(i => ({
              name: i.description,
              quantity: i.quantity,
            })),
            coupon,
            status: shipment ? 'shipped' : 'processing',
            tracking: shipment
              ? { carrier: shipment.carrier, number: shipment.tracking_number }
              : null,
          };
        } catch {
          return null;
        }
      })
    );

    const validOrders = orders.filter(Boolean);
    validOrders.sort((a, b) => new Date(b.date) - new Date(a.date));
    return res.status(200).json({ orders: validOrders });
  }

  // ── Full data export (GET, admin) ────────────────────────────
  if (req.method === 'GET' && req.query.action === 'export') {
    if (req.query.password !== process.env.ADMIN_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });
    const supabase = getSupabase();
    const [{ data: products }, { data: overrides }, { data: settings }] = await Promise.all([
      supabase.from('custom_products').select('*').order('created_at', { ascending: false }),
      supabase.from('product_overrides').select('*'),
      supabase.from('site_settings').select('*'),
    ]);
    return res.status(200).json({
      exported_at: new Date().toISOString(),
      site: 'lypspace.digital',
      custom_products: products || [],
      product_overrides: overrides || [],
      site_settings: settings || [],
    });
  }

  // ── Cloudinary signed upload (GET, admin) ──────────────────────
  if (req.method === 'GET' && req.query.action === 'sign-upload') {
    const crypto = require('crypto');
    const timestamp = Math.round(Date.now() / 1000);
    const folder = 'lyp-space';
    const str = `folder=${folder}&timestamp=${timestamp}${process.env.CLOUDINARY_API_SECRET}`;
    const signature = crypto.createHash('sha1').update(str).digest('hex');
    return res.status(200).json({
      timestamp, signature,
      api_key: process.env.CLOUDINARY_API_KEY,
      cloud_name: 'dhsgdejtf',
      folder
    });
  }

  // ── Site settings (GET, public) ───────────────────────────────
  if (req.method === 'GET' && req.query.action === 'settings') {
    const supabase = getSupabase();
    const { data } = await supabase.from('site_settings').select('key,value');
    const settings = {};
    (data || []).forEach(r => { if (!r.key.startsWith(ADMIN_VARIANT_PREFIX)) settings[r.key] = r.value; });
    return res.status(200).json({ settings });
  }

  // ── Custom products (GET) ──────────────────────────────────────
  if (req.method === 'GET' && req.query.action === 'products') {
    const isAdmin = req.query.pw === process.env.ADMIN_PASSWORD;
    const supabase = getSupabase();
    const { data } = await supabase.from('custom_products').select('*').order('created_at', { ascending: false });
    let products = data || [];
    if (!isAdmin) {
      // Read hidden handles from site_settings
      const { data: settRows } = await supabase.from('site_settings').select('value').eq('key', 'hidden_products').single();
      const hiddenHandles = settRows ? JSON.parse(settRows.value || '[]') : [];
      products = products.filter(p => !hiddenHandles.includes(p.handle));
    }
    return res.status(200).json({ products });
  }

  // ── Newsletter subscribers list (GET, admin) ─────────────────────
  if (req.method === 'GET' && req.query.action === 'list-subscribers') {
    if (req.query.password !== process.env.ADMIN_PASSWORD)
      return res.status(401).json({ error: 'Unauthorized' });
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('newsletter_subscribers')
      .select('email, created_at')
      .order('created_at', { ascending: false });
    if (error) {
      console.error('[checkout] list-subscribers: query failed — MANUAL RECOVERY NEEDED', {
        table: 'newsletter_subscribers', error: error.message,
      });
    }
    return res.status(200).json({ subscribers: data || [] });
  }

  if (req.method !== 'POST') return res.status(405).end();

  if (req.body?.action === 'quote-prices') {
    try {
      const items=req.body.items;
      if(!Array.isArray(items)||items.length>100) return res.status(400).json({error:'Invalid cart'});
      const {quote}=require('./_lib/variant-quote');
      return res.status(200).json({items:await quote(getSupabase(),items,req.body.allowUnavailable === true)});
    } catch(err) { return res.status(409).json({error:err.message}); }
  }

  const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { action, code, email: validateEmail } = req.body || {};

  // ── Newsletter subscribe (public) ─────────────────────────────────
  if (action === 'subscribe') {
    const { email: subEmail } = req.body || {};
    const normalizedEmail = typeof subEmail === 'string' ? subEmail.trim().toLowerCase() : subEmail;
    const isValidEmail = typeof normalizedEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail);
    if (!isValidEmail) return res.status(400).json({ error: 'Valid email required' });

    const supabase = getSupabase();
    const { data: existing, error: selectError } = await supabase
      .from('newsletter_subscribers')
      .select('email')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (selectError) {
      console.error('[checkout] subscribe: select failed — MANUAL RECOVERY NEEDED', {
        email: normalizedEmail, error: selectError.message,
      });
    }

    if (!existing) {
      const { error: insertError } = await supabase.from('newsletter_subscribers').insert({ email: normalizedEmail });
      if (insertError) {
        console.error('[checkout] subscribe: insert failed — MANUAL RECOVERY NEEDED', {
          email: normalizedEmail, error: insertError.message,
        });
      }
      try {
        await resend.emails.send({
          from: FROM_EMAIL,
          to: normalizedEmail,
          subject: 'Welcome to LYP SPACE',
          html: `
            <div style="font-family:Helvetica Neue,Arial,sans-serif;max-width:600px;margin:0 auto;color:#111;padding:40px 0;">
              <h2 style="font-weight:400;letter-spacing:0.04em;margin-bottom:24px;">Welcome to LYP SPACE</h2>
              <p style="margin-bottom:16px;">Thanks for subscribing — you'll be the first to hear about exclusive deals and new arrivals.</p>
            </div>
          `,
        });
      } catch (err) {
        console.error('[checkout] subscribe: welcome email failed to send', { email: normalizedEmail, error: err.message });
      }
    }

    return res.status(200).json({ subscribed: true });
  }

  // ── Save a single color independently of the rest of the product ──
  if (action === 'save-color-swatch') {
    const {password,handle,kind,slot,label,color}=req.body||{};
    if (!password || password!==process.env.ADMIN_PASSWORD) return res.status(401).json({error:'Unauthorized'});
    if (typeof handle!=='string'||!handle||!['custom','catalog'].includes(kind)||![1,2,3].includes(slot)||
        typeof label!=='string'||!label.trim()||(color!==null&&!/^#[0-9a-f]{6}$/i.test(String(color)))) {
      return res.status(400).json({error:'Invalid color selection'});
    }
    const supabase=getSupabase();
    const {patchSwatch,patchCatalogSwatch,verifySwatch}=require('./_lib/color-swatch-store');
    try {
      let variants;
      if(kind==='custom'){
        const {data,error}=await supabase.from('custom_products').select('variants').eq('handle',handle).maybeSingle();
        if(error||!data)throw new Error('Could not load current product colors');
        const updated=patchSwatch(data.variants,slot,label,color);
        const result=await supabase.from('custom_products').update({variants:updated}).eq('handle',handle).select('variants').maybeSingle();
        if(result.error||!result.data)throw new Error('Color save failed');
        variants=result.data.variants;
      }else{
        const product=require('../products.json').find(p=>p.handle===handle);
        if(!product)throw new Error('Product not found');
        const key=ADMIN_VARIANT_PREFIX+handle;
        const {data,error}=await supabase.from('site_settings').select('value').eq('key',key).maybeSingle();
        if(error)throw new Error('Could not load current product colors');
        const updated=patchCatalogSwatch(data?JSON.parse(data.value):[],product.variants,slot,label,color);
        const result=await supabase.from('site_settings').upsert({key,value:JSON.stringify(updated),updated_at:new Date().toISOString()}).select('value').maybeSingle();
        if(result.error||!result.data)throw new Error('Color save failed');
        variants=JSON.parse(result.data.value);
      }
      if(!verifySwatch(variants,slot,label,color))throw new Error('Color save could not be verified; please try again.');
      return res.status(200).json({ok:true,variants});
    }catch(err){
      return res.status(409).json({error:err.message});
    }
  }

  // ── Product update (admin) ───────────────────────────────────────
  if (action === 'product-update') {
    const { password, handle, in_stock, price, sale_price, description, variant_qtys, admin_variants } = req.body || {};
    if (password !== process.env.ADMIN_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });
    if (!handle) return res.status(400).json({ error: 'handle required' });
    const supabase = getSupabase();
    const update = { handle, updated_at: new Date().toISOString() };
    if (typeof in_stock === 'boolean') update.in_stock = in_stock;
    if (price !== undefined) update.price = price === '' ? null : parseFloat(price);
    if (sale_price !== undefined) update.sale_price = sale_price === '' ? null : parseFloat(sale_price);
    if (description !== undefined) update.description = description;
    if (variant_qtys !== undefined) update.variant_qtys = variant_qtys;
    if (admin_variants !== undefined && !Array.isArray(admin_variants)) {
      return res.status(400).json({ error: 'Invalid variant prices' });
    }
    const { error } = await supabase.from('product_overrides').upsert(update);
    if (error) { console.error('[checkout] product-update failed', error); return res.status(500).json({ error: 'Save failed: ' + error.message }); }
    if (admin_variants !== undefined) {
      const { error: pricesError } = await supabase.from('site_settings').upsert({
        key: ADMIN_VARIANT_PREFIX + handle, value: JSON.stringify(admin_variants),
        updated_at: new Date().toISOString()
      });
      if (pricesError) return res.status(500).json({ error: 'Variant price save failed: ' + pricesError.message });
    }
    return res.status(200).json({ ok: true });
  }

  // ── Create / update custom product (admin) ─────────────────────
  if (action === 'create-product') {
    const { password, handle, title, type, price, sale_price, description, images, variants, unlisted, isNew } = req.body || {};
    if (password !== process.env.ADMIN_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });
    if (!handle || !title) return res.status(400).json({ error: 'handle and title required' });
    const supabase = getSupabase();

    // A brand-new product whose auto-generated handle collides with an existing
    // one would otherwise silently overwrite it via upsert — disambiguate instead.
    let finalHandle = handle;
    if (isNew) {
      const { data: existingHandles } = await supabase.from('custom_products').select('handle');
      const taken = new Set((existingHandles || []).map(r => r.handle));
      if (taken.has(finalHandle)) {
        let n = 2;
        while (taken.has(`${handle}-${n}`)) n++;
        finalHandle = `${handle}-${n}`;
      }
    }

    const hasVariants = variants && variants.length > 0;
    const total_qty = hasVariants
      ? variants.reduce((s, v) => s + (parseInt(v.qty) || 0), 0)
      : (unlisted ? 999999 : 0);
    const { error } = await supabase.from('custom_products').upsert({
      handle: finalHandle, title, type: type || '', price: parseFloat(price) || 0,
      sale_price: sale_price ? parseFloat(sale_price) : null,
      description: description || '', images: images || [], variants: variants || [],
      unlisted: !!unlisted,
      total_qty, created_at: new Date().toISOString()
    });
    if (error) { console.error('[checkout] create-product failed', error); return res.status(500).json({ error: 'Save failed: ' + error.message }); }
    return res.status(200).json({ ok: true, handle: finalHandle });
  }

  // ── Save site setting (admin) ──────────────────────────────────
  if (action === 'save-setting') {
    const { password, key, value } = req.body || {};
    if (password !== process.env.ADMIN_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });
    if (!key) return res.status(400).json({ error: 'key required' });
    const supabase = getSupabase();
    const { error } = await supabase.from('site_settings').upsert({ key, value, updated_at: new Date().toISOString() });
    if (error) { console.error('[checkout] save-setting failed', error); return res.status(500).json({ error: 'Save failed: ' + error.message }); }
    return res.status(200).json({ ok: true });
  }

  // ── Toggle product visibility (admin) ─────────────────────────
  if (action === 'toggle-hidden') {
    const { password, handle, hidden } = req.body || {};
    if (password !== process.env.ADMIN_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });
    const supabase = getSupabase();
    const { data: row } = await supabase.from('site_settings').select('value').eq('key', 'hidden_products').single();
    let hiddenHandles = row ? JSON.parse(row.value || '[]') : [];
    if (hidden) {
      if (!hiddenHandles.includes(handle)) hiddenHandles.push(handle);
    } else {
      hiddenHandles = hiddenHandles.filter(h => h !== handle);
    }
    const { error } = await supabase.from('site_settings').upsert({ key: 'hidden_products', value: JSON.stringify(hiddenHandles), updated_at: new Date().toISOString() });
    if (error) { console.error('[checkout] toggle-hidden failed', error); return res.status(500).json({ error: 'Save failed: ' + error.message }); }
    return res.status(200).json({ ok: true });
  }

  // ── Delete custom product (admin) ──────────────────────────────
  if (action === 'delete-product') {
    const { password, handle } = req.body || {};
    if (password !== process.env.ADMIN_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });
    const supabase = getSupabase();
    const { error } = await supabase.from('custom_products').delete().eq('handle', handle);
    if (error) { console.error('[checkout] delete-product failed', error); return res.status(500).json({ error: 'Delete failed: ' + error.message }); }
    return res.status(200).json({ ok: true });
  }

  if (action === 'validate') {
    if (!code || !validateEmail)
      return res.status(400).json({ error: 'code and email required' });

    const { getSupabase } = require('./_lib/supabase');
    const upperCode = code.toUpperCase();

    const { data: promoCodes } = await stripe.promotionCodes.list({
      code: upperCode,
      limit: 1,
      active: true,
    });
    const promo = promoCodes[0];

    if (!promo)
      return res.status(200).json({ valid: false, error: 'Invalid discount code' });

    if (promo.expires_at && promo.expires_at < Math.floor(Date.now() / 1000))
      return res.status(200).json({ valid: false, error: 'This code has expired' });

    if (promo.max_redemptions != null && promo.times_redeemed >= promo.max_redemptions)
      return res.status(200).json({ valid: false, error: 'This code has reached its usage limit' });

    const supabase = getSupabase();
    const { data: existing } = await supabase
      .from('coupon_uses')
      .select('id')
      .eq('coupon_code', upperCode)
      .eq('email', validateEmail)
      .maybeSingle();

    if (existing)
      return res.status(200).json({ valid: false, error: 'This code can only be used once per customer' });

    const coupon = promo.coupon;
    const isPercent = coupon.percent_off != null;
    const discount = isPercent
      ? { type: 'percent', value: coupon.percent_off }
      : { type: 'amount', value: coupon.amount_off / 100, currency: coupon.currency };
    const message = isPercent
      ? `${coupon.percent_off}% off applied`
      : `${coupon.currency.toUpperCase()} ${(coupon.amount_off / 100).toFixed(2)} off applied`;

    return res.status(200).json({ valid: true, discount, promotion_code_id: promo.id, message });
  }

  if (action === 'check-member') {
    const { email: checkEmail } = req.body || {};
    if (!checkEmail) return res.status(400).json({ error: 'email required' });
    const supabase = getSupabase();
    const { data: user } = await supabase
      .from('users')
      .select('is_member')
      .eq('email', checkEmail)
      .maybeSingle();
    return res.status(200).json({ is_member: !!(user && user.is_member) });
  }

  if (action === 'record-paypal-order') {
    const {
      email: paypalEmail, paypal_order_id, amount: paypalAmount,
      shipping_name, shipping_street, shipping_city, shipping_state, shipping_postal_code, shipping_country, shipping_phone,
    } = req.body || {};
    if (!paypalEmail || !paypal_order_id || paypalAmount == null)
      return res.status(400).json({ error: 'email, paypal_order_id, and amount required' });

    const supabase = getSupabase();
    try {
      await supabase.from('order_links').insert({
        paypal_order_id,
        payment_provider: 'paypal',
        customer_email: paypalEmail,
        shipping_name: shipping_name || null,
        shipping_street: shipping_street || null,
        shipping_city: shipping_city || null,
        shipping_state: shipping_state || null,
        shipping_postal_code: shipping_postal_code || null,
        shipping_country: shipping_country || null,
        shipping_phone: shipping_phone || null,
      });
    } catch (err) {
      console.error('[checkout] record-paypal-order insert failed — MANUAL RECOVERY NEEDED', {
        paypal_order_id, customer_email: paypalEmail, error: err.message,
      });
    }
    return res.status(200).json({ recorded: true });
  }

  const {
    price_id, email, items, promotion_code_id, coupon_code, quantity, amount, product_name,
    shipping_name, shipping_street, shipping_city, shipping_state, shipping_postal_code, shipping_country, shipping_phone,
  } = req.body || {};
  const normalizedCouponCode = coupon_code ? coupon_code.toUpperCase() : '';
  if (!email) return res.status(400).json({ error: 'email required' });

  function dynamicLineItem(name, amt, qty) {
    return {
      price_data: {
        currency: 'usd',
        product_data: { name },
        unit_amount: Math.round(parseFloat(amt) * 100),
      },
      quantity: Math.max(1, parseInt(qty) || 1),
    };
  }

  // Re-read live prices immediately before creating a Stripe payment session.
  let verifiedSale = false;
  const quoteItems = items && Array.isArray(items) && items.length
    ? items.map(i=>({...i, name:i.price_data?.name, price:i.price_data?.amount}))
    : [{handle:req.body.handle,variant:req.body.variant,name:product_name,price:amount,qty:quantity,price_id}];
  let verified;
  if (quoteItems.some(i=>i.handle&&!i.price_id)) {
    try {
      verified=await require('./_lib/variant-quote').quote(getSupabase(),quoteItems);
      verifiedSale=verified.some(i=>i.onSale);
      if (quoteItems.some((i,index)=>i.handle&&!i.price_id&&Math.round(Number(i.price)*100)!==Math.round(verified[index].price*100)))
        return res.status(409).json({error:'Price updated. Please review the current price and try again.'});
    } catch(err) { return res.status(409).json({error:err.message}); }
  }
  let line_items;
  if (items && Array.isArray(items) && items.length) {
    line_items = items.map((i, idx) => {
      if (i.price_id) return { price: i.price_id, quantity: Math.max(1, parseInt(i.quantity) || 1) };
      if (i.price_data) return dynamicLineItem(i.price_data.name, verified?.[idx]?.price ?? i.price_data.amount, i.quantity);
      return null;
    }).filter(Boolean);
  } else if (price_id) {
    line_items = [{ price: price_id, quantity: Math.max(1, parseInt(quantity) || 1) }];
  } else if (amount && product_name) {
    line_items = [dynamicLineItem(product_name, verified?.[0]?.price ?? amount, quantity)];
  } else {
    return res.status(400).json({ error: 'price_id, items, or amount+product_name required' });
  }

  const params = {
    mode: 'payment',
    line_items,
    customer_email: email,
    success_url: `${process.env.SITE_URL}/dashboard?checkout=success`,
    cancel_url: `${process.env.SITE_URL}/checkout`,
    metadata: {
      coupon_code: normalizedCouponCode,
      shipping_name: shipping_name || '',
      shipping_street: shipping_street || '',
      shipping_city: shipping_city || '',
      shipping_state: shipping_state || '',
      shipping_postal_code: shipping_postal_code || '',
      shipping_country: shipping_country || '',
      shipping_phone: shipping_phone || '',
    },
  };

  const { handle: singleHandle } = req.body || {};
  const saleHandles = [
    ...(singleHandle ? [singleHandle] : []),
    ...((items || []).map(i => i.handle).filter(Boolean)),
  ];

  async function anyHandleOnSale(handles) {
    if (!handles.length) return false;
    const supabase = getSupabase();
    try {
      const [{ data: overrides, error: overridesError }, { data: customs, error: customsError }] = await Promise.all([
        supabase.from('product_overrides').select('sale_price').in('handle', handles),
        supabase.from('custom_products').select('sale_price').in('handle', handles),
      ]);
      if (overridesError || customsError) {
        console.error('anyHandleOnSale: query error, failing closed (treating as on sale)', {
          handles, overridesError, customsError,
        });
        return true;
      }
      // Only checks sale_price > 0, not sale_price < price: this function doesn't have access to the
      // authoritative price for catalog products (which may live in the static products.json, not this
      // table). The admin UI (admin-products.html saveProduct()) prevents sale_price >= price from ever
      // being saved, which is what keeps this simplification safe.
      return [...(overrides || []), ...(customs || [])].some(r => r.sale_price != null && r.sale_price > 0);
    } catch (err) {
      console.error('anyHandleOnSale: threw, failing closed (treating as on sale)', { handles, error: err });
      return true;
    }
  }

  const onSale = verifiedSale || await anyHandleOnSale(saleHandles);

  if (!onSale && promotion_code_id) {
    params.discounts = [{ promotion_code: promotion_code_id }];
  } else if (!onSale) {
    const supabase = getSupabase();
    const { data: user } = await supabase.from('users').select('is_member').eq('email', email).maybeSingle();
    if (user && user.is_member) {
      let memberCouponId;
      try {
        await stripe.coupons.retrieve(MEMBER_COUPON_ID);
        memberCouponId = MEMBER_COUPON_ID;
      } catch {
        const created = await stripe.coupons.create({ id: MEMBER_COUPON_ID, percent_off: 15, duration: 'once' });
        memberCouponId = created.id;
      }
      params.discounts = [{ coupon: memberCouponId }];
    }
  }

  const session = await stripe.checkout.sessions.create(params);
  return res.status(200).json({ url: session.url });
};
