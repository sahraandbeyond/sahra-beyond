/* r167 (27 Nov 2026, audit round 2): ONE delivery, returns and exchanges block for every product page (Founding Edition,
   Sahel, Sahra Trail, the bag), so the facts and wording never drift apart. Matches policies.html.
   AED amounts carry .sb-thr (a threshold, rounded up) or .sb-amt (a fee) so assets/sahra-market.js shows them in the
   visitor's currency. No flag emoji (Windows draws them as letter codes); the UAE flag is an inline SVG. */
const FLAG = '<svg class="shipflag" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" fill="#fff"/><rect width="30" height="6.7" fill="#3F6B3A"/><rect y="13.3" width="30" height="6.7" fill="#000"/><rect width="8" height="20" fill="#FF0000"/></svg>';
const CARDS = `<div class="shipcards">
    <div class="shipcard shipcard-uae"><b>${FLAG} United Arab Emirates</b>
      <span>Next working day to every emirate, Al Ain included: order by 2 pm. <strong>Free on orders over AED 100</strong>, AED 15 below that</span>
      <span>Free returns and size exchanges within 30 days</span></div>
    <div class="shipcard shipcard-gcc"><b><a href="/gcc-delivery/" style="color:inherit">GCC</a> <span class="shipsub">Saudi Arabia · Qatar · Oman · Bahrain · Kuwait</span></b>
      <span>3–5 working days: <span class="sb-amt" data-aed="50">AED 50</span>, <strong>free over <span class="sb-thr" data-aed="229">AED 229</span></strong></span>
      <span>Duties, if any, are payable on arrival</span></div>
    <div class="shipcard shipcard-intl"><b>Worldwide</b>
      <span>7–14 working days: <span class="sb-amt" data-aed="80">AED 80</span></span>
      <span>Duties and import taxes are payable on arrival</span></div>
  </div>`;
/* r170 (29 Nov 2026, text panel): the order-by time and the 30 days are already on the cards above */
/* 2 Dec 2026 (product page panel): "No cash on delivery" left the line under the price and is said here, with the ways to pay */
const FOOT = 'Pay by Apple Pay, Google Pay, card or Tabby; no cash on delivery. Returns must be unworn with tags; outside the UAE you cover return postage. Refunds are issued within 5–7 working days of the return arriving.';
/* r218 (30 Dec 2026, Faheem): the buy block names the tote and AED 30 only; the rest of what comes with an order is said here */
/* r219 (30 Dec 2026, Faheem): an order that includes Sahra Trail gets the Trailhead Bag in place of the tote, so the tote sentence names both */
/* gift: 'tote', 'bag' (Sahra Trail pieces) or '' (the Trailhead Bag on its own earns the credit only). As the bag does it: giftEarningQty and syncBag, assets/sahra-cart.js */
const BAG = '<a href="/products/trailhead-bag/">Trailhead Bag</a>', GIFT = { tote: `<a href="/tote/">Sahra Tote</a>, or the ${BAG} if it includes Sahra Trail`, bag: BAG };
const EXTRA = (cls, gift) => `<p class="${cls}">${gift ? `Your order comes with a free ${GIFT[gift]}, shown in your bag as free, and ` : 'Every order comes with '}AED 30 credit for your next order (AED 50 when you spend AED 359 or more).<span class="sb-aed-only"> Any two AED 199 tees: AED 359; each extra one AED 179.50.</span></p>
  <p class="${cls} sb-ship-uae">Gift? Tick \u201cThis is a gift\u201d in your bag and we add a card with your message. You can also hide the prices on the packing slip.</p>`;
module.exports = { CARDS, FOOT, EXTRA };
