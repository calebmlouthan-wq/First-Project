// Parse one AMC order email (plain-text body) into a row. Returns null if not a ticket order.
function parseOrder(raw) {
  const t = raw
    .replace(/&zwnj;|&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&trade;/g, '™').replace(/&mdash;/g, '—').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'");
  const m = re => (t.match(re) || [])[1];
  const money = re => [...t.matchAll(re)].reduce((s, x) => s + parseFloat(x[1]), 0);
  const show = t.match(/Ticket Confirmation#:\s*(?:https?:\S+\s*)?\d+\s*\n\s*(.+?)\s*\n\s*(\d{1,2}:\d\d [AP]M) (\d{1,2}\/\d{1,2}\/\d{4})\s*\n\s*(.+?)\s*\n/);
  if (!show) return null;
  const fr = t.match(/after the listed showtime\.\s*\n(?:\s*([^\n(]+?)\s*\n)?\s*\(([^)]+)\)/);
  const addr = t.match(/covered\.\s*\n\s*.+\n\s*(.+?)\s*\n\s*(.+?)\s*\n/);
  const ticket = t.match(/Ticket:\s*(.+?);\s*\$([\d.]+)/);
  return {
    order: m(/Order Number:\s*(?:https?:\S+\s*)?(\d+)/),
    orderDate: m(/Order Date:\s*([\d/]+)/),
    title: show[1],
    time: show[2],
    date: show[3],
    theatre: show[4],
    format: fr && fr[1] ? fr[1] : '',
    rating: fr ? fr[2] : '',
    auditorium: m(/Auditorium:\s*(\S+)/) || '',
    seats: (m(/Reserved Seats:\s*(.+)/) || '').trim(),
    tickets: ticket ? ticket[1] : '',
    price: ticket ? parseFloat(ticket[2]) : 0,
    saved: money(/A-List Savings:\s*-\$([\d.]+)/g),
    fee: money(/Waived Convenience Fee:\s*\$([\d.]+)/g),
    paid: parseFloat(m(/Ticket Total:\s*\$([\d.]+)/) || '0'),
    address: addr ? addr[1] + ', ' + addr[2] : '',
  };
}
if (typeof module !== 'undefined') module.exports = parseOrder;

// A-List membership charge email -> {date, total} or null.
function parseMembership(raw) {
  const total = (raw.match(/Membership Total:\s*\$([\d.]+)/) || [])[1];
  const date = (raw.match(/Order Date:\s*([\d/]+)/) || [])[1];
  return total && date ? { date, total: parseFloat(total) } : null;
}
if (typeof module !== 'undefined') module.exports.parseMembership = parseMembership;
