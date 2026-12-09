// Run: node amc-log/parse.test.js  (sample trimmed from a real AMC email, name/IDs faked)
const assert = require('assert');
const parseOrder = require('./parse.js');
const body = `
 Order Number:
https://click.email.amctheatres.com/?qs=abc
1288771052

 Order Date: 12/5/2026

 Ticket Confirmation#:

https://click.email.amctheatres.com/?qs=def
0750095119

 Behemoth!

 6:35 PM 12/9/2026

 AMC Southpoint 17

 The listed showtime is when trailers and additional content begin. The movie will start 25-30 minutes after the listed showtime.

 MacGuffins
 (R)

 Auditorium: 14

 Reserved Seats: E5

 Ticket: 1 Adult; $13.89

 1 AMC Stubs A-List Savings: -$13.89

 Ticket Total: $0.00

 Waived Convenience Fee:$2.69

 Theatre Information

 Need directions to the theatre? We've got you covered.

 AMC Southpoint 17

 8030 Renaissance Parkway

 Durham, NC 27713
`;
const r = parseOrder(body);
assert.deepStrictEqual(r, {
  order: '1288771052', orderDate: '12/5/2026', title: 'Behemoth!', time: '6:35 PM', date: '12/9/2026',
  theatre: 'AMC Southpoint 17', format: 'MacGuffins', rating: 'R', auditorium: '14', seats: 'E5',
  tickets: '1 Adult', price: 13.89, saved: 13.89, fee: 2.69, paid: 0,
  address: '8030 Renaissance Parkway, Durham, NC 27713',
});
assert.strictEqual(parseOrder('Oops! Your gifts were delayed'), null);
// no premium format line
assert.strictEqual(parseOrder(body.replace(' MacGuffins\n', '')).format, '');
console.log('parse ok');
assert.deepStrictEqual(parseOrder.parseMembership(' Order Date: 7/31/2026\n A-List Membership: $25.99\n Membership Total: $27.87\n'), { date: '7/31/2026', total: 27.87 });
assert.strictEqual(parseOrder.parseMembership(body), null);
console.log('membership ok');
