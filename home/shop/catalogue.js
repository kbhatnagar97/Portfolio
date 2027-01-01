// Everything that can go into the bag on the quote page, with its price. Change a number here and every page follows.
// Prices are in pounds, before any tax. Other currencies are worked out from RATES.
//
// A part can say:
//   price    once, in pounds. monthly: every month instead
//   sizes    a choice of sizes, each with its own price. The first is the usual one
//   each     it can be taken more than once, and this is what one of them is called. most: how many at most
//   needs    parts that have to be in the bag before this one works
//   has      parts that come with it
//   pays     what has to be paid to another company to run it, from PAYS
//   seen     where it can be seen working, from SEEN
//   only     the starts it is sold with. Every other start already has it
// A start can also say: like (a site of that kind he built, from SEEN) and basics: false (BASICS do not come with it)

export const CURRENCIES = { GBP: { sign: '£', rate: 1 }, USD: { sign: '$', rate: 1.27 }, EUR: { sign: '€', rate: 1.2 }, INR: { sign: '₹', rate: 119 } };
export const RATES_FROM = '30 December 2026'; // Bank of England

// comes with every new site, whichever it starts from
export const BASICS = ['Perfect on phones, tablets and laptops', 'Quick to open, even on an old phone', 'Contact form', 'A picture and a line whenever your link is shared', 'Titles and descriptions Google can read', 'A safe https address', 'Two rounds of changes', 'Launch day, with everything in your name'];

export const STARTS = [
  { id: 'own', name: 'The site you already have', price: 850, line: 'I check all of it first. Then you add only what it needs.', gives: ['A check of its code, speed, search and safety', 'A written list of what to fix first', 'After that, add any single part below'], basics: false },
  { id: 'page', name: 'One great page', price: 5900, line: 'Calm, clear, and made to get you booked.', gives: ['One long page, designed for you', 'Up to seven sections'], like: 'therapy-site' },
  { id: 'site', name: 'A full website', price: 13500, line: 'Five pages, and you can change the words yourself.', gives: ['Five pages, designed for you'], has: ['cms', 'seo', 'stats'] },
  { id: 'live', name: 'A site that reacts', price: 28000, line: 'It answers every move of the hand.', gives: ['Five pages, designed for you', 'Movement on every screen'], has: ['cms', 'seo', 'stats', 'hero', 'motion', 'scene'], like: 'orbitalspace' },
  { id: 'world', name: 'A 3D world', price: 49500, line: 'You go inside it, turn it and take it apart.', gives: ['A whole journey in 3D, led by the scroll', 'Five pages that open inside it'], has: ['cms', 'seo', 'stats', 'hero', 'motion', 'scene', 'story', 'sound'], like: 'portfolio' },
  { id: 'shop', name: 'An online shop', price: 22500, line: 'Products, cart, payments and orders.', gives: ['Five pages, and a page for every product', 'Your first 50 products, loaded'], has: ['cms', 'seo', 'stats', 'pay', 'store'] },
  { id: 'app', name: 'A web app', price: 42000, line: 'People sign in and get something done.', gives: ['The first version of your idea, up to eight screens', 'A database, set up and safe'], has: ['stats', 'login', 'profile', 'notify', 'dash'], like: 'habit-tracker' },
];

export const SHELVES = [
  { id: 'pages', name: 'Pages and words', parts: [
    { id: 'extra', name: 'Extra page', price: 850, each: 'page', most: 40, line: 'About, services, a city, a campaign.', gives: ['Designed to match the rest', 'Words and pictures placed for you'] },
    { id: 'cms', name: 'Edit it yourself', price: 2100, line: 'Change words and pictures any time.', gives: ['A simple editor, no code', 'See a change before it goes live', 'A short film on how to use it'] },
    { id: 'blog', name: 'Blog', price: 1300, needs: ['cms'], line: 'Ready for your first post.', gives: ['List, post and topic pages', 'A share picture for every post', 'A feed that readers can follow'] },
    { id: 'showcase', name: 'Showcase of your work', price: 1700, needs: ['cms'], line: 'A page for every project, added by you.', gives: ['Big pictures and film', 'Filters by kind of work'] },
    { id: 'jobs', name: 'Open jobs', price: 2100, needs: ['cms'], line: 'Post a job. Get applications in one place.', gives: ['A page for every job', 'A form that takes a CV', 'Ready for Google job search'] },
    { id: 'copy', name: 'Words written for you', price: 500, each: 'page', most: 40, line: 'I write it. You approve it.', gives: ['A short call about what you do', 'Two rounds of changes'] },
    { id: 'lang', name: 'Another language', price: 3400, each: 'language', most: 12, line: 'Your pages, in one more language.', gives: ['Up to 3,000 words translated by a person', 'Its own addresses, so Google finds both', 'A switch that remembers the choice'] },
    { id: 'rtl', name: 'Right to left reading', price: 1700, needs: ['lang'], line: 'For Arabic, Hebrew and Urdu.', gives: ['Every layout turned round properly', 'Type chosen for that script'] },
    { id: 'move', name: 'Move your old site over', price: 3400, line: 'Every page finds its new address.', gives: ['Up to 50 pages brought across', 'Every old page address leads to the right new one', 'Google told about the move'], seen: 'buskers' },
    { id: 'gallery', name: 'Photo gallery', price: 850, line: 'Full screen, quick, and easy to swipe.', gives: ['Pictures made small without looking it', 'Captions and credits'] },
    { id: 'files', name: 'Files to download', price: 600, line: 'Brochures, menus, forms.', gives: ['See how often each one is taken', 'Ask for an email first, if you like'] },
    { id: 'faq', name: 'Questions and answers', price: 450, line: 'Answers people can search.', gives: ['Up to 20 answers', 'Marked up so search engines understand them'] },
  ] },
  { id: 'look', name: 'Look and brand', parts: [
    { id: 'logo', name: 'Logo', price: 3400, line: 'A mark that works from a tab icon to a shop front.', gives: ['Three directions to choose from', 'Two rounds of changes', 'Every file you will ever need'] },
    { id: 'guide', name: 'Full brand guide', price: 7600, has: ['logo'], line: 'Logo, colors, type, pictures and voice, in one book.', gives: ['The logo is part of it', 'Rules with examples, not only rules', 'Templates for posts and slides'] },
    { id: 'hero', name: 'Interactive first screen', price: 5100, line: 'The first screen answers your cursor.', gives: ['Made for your brand, not a template', 'Works by touch too'] },
    { id: 'motion', name: 'Motion all through', price: 4300, line: 'Every press and scroll feels alive.', gives: ['Scrolling, hovering, opening and closing', 'Calm version for people who ask for less movement'], seen: 'buskers' },
    { id: 'scene', name: 'One 3D scene', price: 8500, line: 'Something real to turn and look at.', gives: ['Modelled and lit for you', 'Kept light enough for phones'], seen: 'orbitalspace' },
    { id: 'story', name: '3D scroll story', price: 34000, has: ['hero', 'motion', 'scene'], line: 'The page becomes a journey.', gives: ['Up to eight stops, joined without a cut', 'The first screen, motion and a 3D scene are part of it'], seen: 'portfolio' },
    { id: 'viewer', name: '3D product viewer', price: 6800, line: 'Turn it, zoom in, see it from below.', gives: ['One product, modelled from your photos', 'Runs in the browser, nothing to install'] },
    { id: 'models', name: 'One more product in 3D', price: 1300, each: 'product', most: 60, needs: ['viewer'], line: 'For the same viewer.', gives: ['Modelled from your photos'] },
    { id: 'configure', name: 'Build your own product', price: 12800, needs: ['viewer'], line: 'People choose parts and colors, and the price follows.', gives: ['Up to six choices', 'A picture of the result to save or share'] },
    { id: 'room', name: 'See it in your room', price: 3400, needs: ['viewer'], line: 'The product on your own floor, through the phone.', gives: ['Right size, on iPhone and Android'] },
    { id: 'draw', name: 'Illustration', price: 450, each: 'drawing', most: 40, line: 'Drawn for you, in one style.', gives: ['A sketch first, then the finished drawing'] },
    { id: 'icons', name: 'Your own icons', price: 1300, line: 'Up to 20, in one family.', gives: ['Sharp at any size'] },
    { id: 'dark', name: 'Light and dark', price: 1300, line: 'Follows the phone, or a switch.', gives: ['Every color checked for reading'] },
    { id: 'sound', name: 'Soundtrack', price: 3400, line: 'Music made for you, led by the scroll.', gives: ['Original, and yours to keep', 'Silent until somebody asks for it'], seen: 'portfolio' },
    { id: 'film', name: 'Launch film', price: 6800, line: 'Thirty to sixty seconds that show it all.', gives: ['Script, motion, music and words on screen', 'Made from your real product'] },
    { id: 'cuts', name: 'Short cuts of the film', price: 1300, needs: ['film'], line: 'Three short ones, upright, for social media.', gives: ['Words on screen, for watching without sound'] },
  ] },
  { id: 'found', name: 'Get found', parts: [
    { id: 'seo', name: 'Search engine optimization', price: 2100, line: 'Built so Google can read every page.', gives: ['What people really search for, per page', 'Site map, structured data and clean addresses', 'Google Search Console, set up in your name'] },
    { id: 'answers', name: 'Found by AI', price: 1300, needs: ['seo'], line: 'Set up so ChatGPT and others can read and quote you.', gives: ['Facts about you in a form they understand', 'A plain text version of the site for them'], seen: 'portfolio' },
    { id: 'maps', name: 'Google Maps listing', price: 850, line: 'Hours, photos, directions and reviews.', gives: ['Your business profile, filled in fully', 'A short link that asks for a review'] },
    { id: 'plan', name: 'Content plan', price: 2600, needs: ['seo'], line: 'Twelve things to write about, and why.', gives: ['Chosen by what people search for', 'An outline for each'] },
    { id: 'article', name: 'Article, written for you', price: 600, each: 'article', most: 24, needs: ['blog'], line: 'About 1,000 words, researched.', gives: ['Pictures and links included', 'One round of changes'] },
    { id: 'stats', name: 'Visitor numbers', price: 850, line: 'See what people do, on one screen.', gives: ['Visits, sources and what gets pressed', 'Up to five goals, such as a booking'] },
    { id: 'ads', name: 'Ad tracking', price: 850, needs: ['stats', 'privacy'], line: 'Know which ad brought which customer.', gives: ['Google and Meta ads connected', 'Waits for consent'] },
    { id: 'landing', name: 'Page for one ad', price: 1700, each: 'page', most: 12, line: 'One promise, one button.', gives: ['Designed for that one campaign'] },
    { id: 'split', name: 'Test two versions', price: 2600, needs: ['stats'], line: 'Half see one, half see the other. The better one stays.', gives: ['The first test, set up and read for you'] },
    { id: 'seomonth', name: 'Search work, every month', monthly: 1700, needs: ['seo'], line: 'Steady work on getting found.', gives: ['New pages, better pages, and links between them', 'A one page report you can read in a minute'] },
  ] },
  { id: 'talk', name: 'Talk to customers', parts: [
    { id: 'form', name: 'Step by step enquiry form', price: 1300, line: 'Short questions, one at a time.', gives: ['Changes with the answers', 'Arrives sorted in your inbox'] },
    { id: 'wa', name: 'WhatsApp button', price: 300, line: 'One tap from the page to your phone.', gives: ['Opens with the first line already written'] },
    { id: 'wabot', name: 'WhatsApp messages from the site', price: 2600, needs: ['wa'], pays: ['whatsapp'], line: 'Confirmations and updates, sent on their own.', gives: ['Up to four messages, sent to WhatsApp for approval', 'Replies reach your phone'] },
    { id: 'news', name: 'Newsletter', price: 1300, pays: ['email'], line: 'Collect addresses. Send something worth opening.', gives: ['Sign up form with a confirming email', 'One template in your look'] },
    { id: 'series', name: 'Welcome emails', price: 1700, needs: ['news'], line: 'Five emails that send themselves.', gives: ['Written, designed and timed'] },
    { id: 'chat', name: 'Live chat with you', price: 4300, needs: ['login'], line: 'They write on the site. You answer from your phone.', gives: ['People sign in, so you know who is asking', 'The talk is still there tomorrow', 'Away message when you sleep'] },
    { id: 'helper', name: 'AI helper', price: 5900, pays: ['ai'], line: 'Answers visitors from your own facts.', gives: ['Told to answer only from your pages and files', 'Says so when it does not know', 'You can read every conversation'] },
    { id: 'helperacts', name: 'AI helper that gets things done', price: 8500, needs: ['helper', 'login'], pays: ['ai'], line: 'It books, changes and looks up orders.', gives: ['Up to five actions', 'Asks before anything that costs money'] },
    { id: 'voice', name: 'AI that talks', price: 8500, needs: ['helper'], pays: ['ai'], line: 'People speak, and it speaks back.', gives: ['A voice chosen with you', 'In the browser, no app needed'] },
    { id: 'desk', name: 'Help desk', price: 4300, needs: ['login'], line: 'Every problem gets a number and an answer.', gives: ['Open, waiting and solved', 'Emails on every change'] },
    { id: 'reviews', name: 'Reviews', price: 850, line: 'Show your real ones, and ask for more.', gives: ['Your Google reviews on the page', 'A message that asks after a visit'] },
  ] },
  { id: 'people', name: 'Accounts and members', parts: [
    { id: 'login', name: 'Sign in', price: 2600, line: 'With Google, or a code by email.', gives: ['No passwords to forget', 'People can download or delete their data'], seen: 'videonote' },
    { id: 'logins', name: 'One more way to sign in', price: 600, each: 'way', most: 4, needs: ['login'], line: 'Apple, Microsoft, or a code by text message.', gives: ['Joins up with the account they already have'] },
    { id: 'twostep', name: 'Two step sign in', price: 1300, needs: ['login'], line: 'A second check for accounts that matter.', gives: ['Any authenticator app', 'Backup codes'] },
    { id: 'profile', name: 'Profiles', price: 1700, needs: ['login'], line: 'A name, a picture, and settings.', gives: ['Public or private, as they choose'] },
    { id: 'saved', name: 'Saved things', price: 1100, needs: ['login'], line: 'A heart to press, and a list to come back to.', gives: ['The same on every device'] },
    { id: 'member', name: 'Members only', price: 2100, needs: ['login'], line: 'Pages that only members can open.', gives: ['Up to three levels', 'A first paragraph for everyone else'] },
    { id: 'roles', name: 'Teams and roles', price: 2600, needs: ['login'], line: 'Who may see it, change it, or pay for it.', gives: ['Invitations by email', 'Up to five roles'] },
    { id: 'company', name: 'Company sign in', price: 3400, needs: ['login', 'roles'], line: 'Staff use the sign in they already have at work.', gives: ['Microsoft, Google or Okta', 'People who leave lose access'] },
    { id: 'notify', name: 'Notifications', price: 2600, needs: ['login'], pays: ['email'], line: 'By email and on the site.', gives: ['People choose which ones they get'] },
    { id: 'direct', name: 'Messages between people', price: 5900, needs: ['login', 'profile'], line: 'One to one, live, with pictures.', gives: ['Seen and typing', 'Block and report'] },
    { id: 'forum', name: 'Community', price: 6800, needs: ['login', 'profile'], line: 'Posts, replies, and a place to belong.', gives: ['Topics, likes and mentions', 'Tools to keep it friendly'] },
    { id: 'invite', name: 'Invite a friend', price: 2600, needs: ['login'], line: 'A personal link, and a reward for both.', gives: ['Counts only real new people'] },
    { id: 'points', name: 'Points and badges', price: 3400, needs: ['login'], line: 'Reasons to come back tomorrow.', gives: ['Streaks, levels and a weekly table'] },
  ] },
  { id: 'sell', name: 'Sell', parts: [
    { id: 'pay', name: 'Payments', price: 1700, pays: ['card'], line: 'Cards, Apple Pay and Google Pay. UPI in India.', gives: ['Receipts by email', 'Refunds in two clicks', 'Money goes straight to your account'], seen: 'astrolenz' },
    { id: 'subs', name: 'Subscriptions', price: 2600, needs: ['pay', 'login'], line: 'Every month or every year, until they cancel.', gives: ['Trials, upgrades and a failed card, handled', 'Cancel without writing to you'] },
    { id: 'store', name: 'Products and cart', price: 8500, needs: ['pay'], line: 'Up to 50 products, stock and orders.', gives: ['Sizes, colors and search', 'Orders on your phone', 'Delivery and return pages'] },
    { id: 'products', name: 'Fifty more products', price: 850, each: 'fifty', most: 40, needs: ['store'], line: 'Loaded for you, from a spreadsheet.', gives: ['Pictures cut to one size'] },
    { id: 'delivery', name: 'Delivery prices and labels', price: 1700, needs: ['store'], line: 'The right price by weight and place.', gives: ['Labels to print', 'Tracking sent to the customer'] },
    { id: 'basket', name: 'Forgotten basket reminder', price: 1100, needs: ['store'], pays: ['email'], line: 'A friendly email to those who almost bought.', gives: ['Two emails, written and timed'] },
    { id: 'rated', name: 'Product reviews', price: 1300, needs: ['store'], line: 'Stars, words and photos from buyers.', gives: ['Only from people who bought it'] },
    { id: 'gift', name: 'Gift cards', price: 1300, needs: ['store'], line: 'Sent by email, on the day you choose.', gives: ['Can be spent in parts'] },
    { id: 'codes', name: 'Discount codes', price: 600, needs: ['pay'], line: 'By amount, by date, or for one person.', gives: ['You make them yourself'] },
    { id: 'invoice', name: 'Invoices and tax', price: 1300, needs: ['pay'], line: 'Tax by the rules you give me, and a proper invoice.', gives: ['A monthly file for your accountant'] },
    { id: 'money', name: 'More currencies', price: 1300, needs: ['pay'], line: 'People pay in their own money.', gives: ['Up to six currencies', 'Your own price in each, if you like'] },
    { id: 'digital', name: 'Sell files', price: 1700, needs: ['pay'], line: 'Music, books, templates, presets.', gives: ['A private link for each buyer'] },
    { id: 'course', name: 'Online course', price: 7700, needs: ['login', 'pay'], line: 'Lessons, progress and a certificate.', gives: ['Video, text and quizzes', 'They pick up where they stopped'] },
    { id: 'tickets', name: 'Tickets', price: 5100, needs: ['pay'], line: 'Sell them, and scan them at the door.', gives: ['A code on every ticket', 'Any phone is the scanner'] },
    { id: 'donate', name: 'Donations', price: 1100, needs: ['pay'], line: 'Once or every month.', gives: ['Amounts you suggest, or their own', 'A thank you email'] },
    { id: 'market', name: 'Many sellers', price: 17000, needs: ['store', 'login', 'roles'], line: 'Others sell on your site, and you keep a share.', gives: ['A page and orders for every seller', 'Money split by itself'] },
  ] },
  { id: 'book', name: 'Book', parts: [
    { id: 'booking', name: 'Booking calendar', price: 1700, line: 'People book without messaging you.', gives: ['Your hours, breaks and holidays', 'Change or cancel without calling'], seen: 'therapy-site' },
    { id: 'deposit', name: 'Deposit when booking', price: 600, needs: ['booking', 'pay'], line: 'Fewer people who never turn up.', gives: ['Part or full amount', 'Your rules for refunds'] },
    { id: 'remind', name: 'Reminders', price: 600, needs: ['booking'], pays: ['email'], line: 'The day before, and an hour before.', gives: ['By email, with a way to move it'] },
    { id: 'sync', name: 'In your own calendar', price: 850, needs: ['booking'], line: 'Google or Outlook, both ways.', gives: ['Busy there means busy here'] },
    { id: 'call', name: 'Video call link', price: 450, needs: ['booking'], line: 'Made and sent with every booking.', gives: ['Google Meet or Zoom'] },
    { id: 'staff', name: 'Several people', price: 1700, needs: ['booking'], line: 'Everyone has their own hours.', gives: ['Choose a person, or whoever is free'] },
    { id: 'rooms', name: 'Rooms, tables or equipment', price: 1700, needs: ['booking'], line: 'Never the same one twice.', gives: ['A plan of the day for you'] },
    { id: 'classes', name: 'Classes and packs', price: 3400, needs: ['booking', 'pay'], line: 'A timetable, places left, and ten for the price of eight.', gives: ['A list of who is coming'] },
    { id: 'wait', name: 'Waiting list', price: 600, needs: ['booking'], line: 'A place opens, and the next one is told.', gives: ['First come, first served'] },
    { id: 'events', name: 'Events calendar', price: 2600, line: 'What is on, by day and by place.', gives: ['Add to my calendar', 'Ready for Google events'], seen: 'hapnin' },
  ] },
  { id: 'data', name: 'Maps, search and numbers', parts: [
    { id: 'map', name: 'Live map', price: 3400, pays: ['maps'], line: 'Your places, on a map that moves.', gives: ['In your colors', 'Quick with hundreds of places'], seen: 'buskers' },
    { id: 'nearest', name: 'Find the nearest', price: 1300, needs: ['map'], line: 'The closest shop, and the way there.', gives: ['Open now, and how far'] },
    { id: 'find', name: 'Search', price: 1700, line: 'Forgives typing mistakes.', gives: ['Results while you type', 'See what people looked for'] },
    { id: 'meaning', name: 'Search by meaning', price: 4300, needs: ['find'], pays: ['ai'], line: 'Ask in your own words. It understands.', gives: ['Finds the answer even if the words differ'] },
    { id: 'filter', name: 'Filters and sorting', price: 1300, line: 'From a hundred to the right three.', gives: ['The address remembers the choice, so it can be shared'] },
    { id: 'feed', name: 'Live numbers from elsewhere', price: 3400, line: 'Prices, weather, scores, flights.', gives: ['One source, checked and kept fresh', 'Still shows something when the source is down'], seen: 'orbitalspace' },
    { id: 'charts', name: 'Charts to play with', price: 2600, line: 'Numbers people can touch.', gives: ['Up to four, made for your numbers'], seen: 'gaussian-visualizer' },
    { id: 'calc', name: 'Price calculator', price: 2600, line: 'They choose, the price follows.', gives: ['Your rules, which you can change'] },
    { id: 'bag', name: 'A bag like this one', price: 5100, line: 'Options, prices, and a quote at the end.', gives: ['Parts that know what they need', 'A link that opens the same bag again'], seen: 'quote' },
    { id: 'quiz', name: 'Quiz', price: 2100, line: 'A few questions, and a result made for them.', gives: ['Up to ten questions', 'A result worth sharing'] },
    { id: 'dash', name: 'Your own dashboard', price: 5100, needs: ['login'], line: 'Orders, people and numbers in one place.', gives: ['The five things you check every day', 'Works on your phone'] },
    { id: 'reports', name: 'Reports', price: 2100, needs: ['dash'], line: 'In your inbox every Monday.', gives: ['Also as a spreadsheet, any time'] },
    { id: 'import', name: 'Bring in your spreadsheets', price: 1300, needs: ['dash'], line: 'Years of rows, cleaned and loaded.', gives: ['Up to three files', 'A list of what did not fit, and why'] },
    { id: 'upload', name: 'People send you files', price: 1700, needs: ['login'], line: 'Photos, documents, drawings.', gives: ['Checked, stored safely, and easy to find'] },
    { id: 'reads', name: 'AI that reads the files', price: 6800, needs: ['upload'], pays: ['ai'], line: 'It pulls out what matters and fills in the form.', gives: ['One kind of document', 'A person says yes before it counts'] },
  ] },
  { id: 'behind', name: 'Work that does itself', parts: [
    { id: 'auto', name: 'One automation', price: 2600, each: 'automation', most: 10, line: 'A robot for one boring daily job.', gives: ['Tells you when something is wrong', 'A switch to stop it'], seen: 'automations' },
    { id: 'connect', name: 'Connect another tool', price: 2100, each: 'tool', most: 10, line: 'Your customer list, accounts or stock.', gives: ['One direction or both', 'Tries again when the other side is down'] },
    { id: 'alerts', name: 'Alerts on your phone', price: 600, line: 'A new order, a new lead, a problem.', gives: ['You choose what may disturb you'], seen: 'automations' },
    { id: 'drafts', name: 'AI writes the first draft', price: 3400, needs: ['cms'], pays: ['ai'], line: 'In your voice. You finish it.', gives: ['Learns from ten things you wrote', 'Nothing is published without you'] },
    { id: 'api', name: 'A door for other programs', price: 5100, needs: ['login'], line: 'Partners connect to you by themselves.', gives: ['Keys, limits and a page that explains it'] },
  ] },
  { id: 'safe', name: 'Safe and fast', parts: [
    { id: 'domain', name: 'Domain and email', price: 450, pays: ['domain', 'mailbox'], line: 'you@yourname.com, landing in inboxes.', gives: ['Bought and owned in your name'] },
    { id: 'cloud', name: 'Cloudflare', price: 600, line: 'Faster worldwide, with a shield in front.', gives: ['Set up, tested and explained'] },
    { id: 'speed', name: 'Speed tuning', price: 1700, line: 'Quick, even on an old phone.', gives: ['Measured before and after', 'Pictures, type and code made lighter'], seen: 'buskers', only: ['own'] },
    { id: 'security', name: 'Security check', price: 3400, line: 'I try to break in. Then I lock what opened.', gives: ['Accounts, payments, forms and files', 'A written list of what was found and fixed'] },
    { id: 'access', name: 'Open to everyone', price: 4300, line: 'Works by keyboard, by voice and by screen reader.', gives: ['Checked against WCAG 2.2 AA, and fixed', 'A page that says so'] },
    { id: 'privacy', name: 'Privacy and cookies', price: 1300, line: 'Written to match what the site really does.', gives: ['Privacy page, terms and a clear choice', 'Nothing counts visitors before they agree'] },
    { id: 'backup', name: 'Backups and alerts', price: 850, line: 'If it breaks, you hear at once.', gives: ['A copy every night', 'A check every five minutes that writes to you'] },
    { id: 'status', name: 'Status page', price: 600, needs: ['backup'], line: 'Customers see what works, and what does not.', gives: ['Updates itself'] },
    { id: 'copy2', name: 'A private copy to test on', price: 600, line: 'Try a change where nobody sees it.', gives: ['Your own address and a key'] },
    { id: 'tests', name: 'Tests that run by themselves', price: 3400, line: 'Every change is checked before it goes live.', gives: ['The ten paths that earn you money'] },
    { id: 'log', name: 'Who did what', price: 1700, needs: ['login', 'roles'], line: 'A record of every change.', gives: ['Search by person or by day'] },
  ] },
  { id: 'apps', name: 'Apps', parts: [
    { id: 'pwa', name: 'On the home screen', price: 1700, line: 'Installs like an app, without a store.', gives: ['Its own icon and full screen'], seen: 'hapnin' },
    { id: 'offline', name: 'Works with no signal', price: 3400, needs: ['pwa'], line: 'On a plane, in a cellar.', gives: ['Changes wait, then send themselves'] },
    { id: 'push', name: 'Messages on the lock screen', price: 1300, needs: ['pwa', 'login'], line: 'Short, rare, and easy to switch off.', gives: ['iPhone, Android and laptop'] },
    { id: 'stores', name: 'In the App Store and Google Play', price: 8500, needs: ['pwa', 'login'], pays: ['stores'], line: 'Your site, as a real app.', gives: ['Store pages and pictures made, and the review sent in', 'One code, so a change reaches both'] },
    { id: 'widget', name: 'Home screen widget', price: 2600, needs: ['stores'], line: 'One number, always there.', gives: ['iPhone and Android'] },
    { id: 'native', name: 'An app built for the phone', price: 38000, needs: ['login'], has: ['stores'], pays: ['stores'], line: 'For when it must feel like part of the phone.', gives: ['iPhone and Android, up to ten screens', 'Camera, sensors and lock screen', 'In both stores'] },
  ] },
  { id: 'after', name: 'After launch', parts: [
    { id: 'care', name: 'Care, every month', line: 'Somebody is watching it, so you need not.', sizes: [{ id: 'light', name: 'Light', monthly: 120, line: 'Updates, and I look at it when something breaks' }, { id: 'steady', name: 'Steady', monthly: 300, line: 'And up to three small changes' }, { id: 'full', name: 'Full', monthly: 850, line: 'And up to ten small changes' }], gives: ['Stop any month'] },
    { id: 'changes', name: 'Ten small changes', price: 850, each: 'set', most: 20, line: 'Use them whenever you like.', gives: ['New words, pictures, or a block on a page', 'Good for a year'] },
    { id: 'train', name: 'Training for your team', price: 450, each: 'session', most: 6, line: 'Ninety minutes, on your own site.', gives: ['Recorded, for whoever joins later'] },
    { id: 'manual', name: 'The manual', price: 600, line: 'Written and filmed, for your site only.', gives: ['The ten things you will really do'] },
    { id: 'posts', name: 'Posts, every month', monthly: 850, line: 'Eight posts for social media, designed and written.', gives: ['You approve each one'] },
  ] },
];

// what other companies charge for running it. Paid to them directly, so it is never in the total
export const PAYS = {
  hosting: { name: 'Hosting', say: 'free for a personal site, about $20 a month for a business', from: 'https://vercel.com/pricing' },
  domain: { name: 'The domain name', say: 'about £10 to £15 a year', from: 'https://www.ionos.co.uk/domains/domain-names' },
  mailbox: { name: 'Each mailbox', say: 'about £6 a month', from: 'https://workspace.google.com/pricing' },
  card: { name: 'Card fees', say: 'from 1.5% and 20p for each sale', from: 'https://stripe.com/gb/pricing' },
  email: { name: 'Sending email', say: 'free up to 3,000 a month', from: 'https://resend.com/pricing' },
  maps: { name: 'The map', say: 'free up to 50,000 views a month', from: 'https://www.mapbox.com/pricing' },
  ai: { name: 'The AI itself', say: 'usually a few pounds for 1,000 conversations', from: 'https://platform.claude.com/docs/en/about-claude/pricing' },
  whatsapp: { name: 'WhatsApp', say: 'a small fee for each message it sends first', from: 'https://business.whatsapp.com/products/platform-pricing' },
  stores: { name: 'The app stores', say: '$99 a year to Apple, $25 once to Google', from: 'https://developer.apple.com/programs/' },
};

// where a part can be seen working
export const SEEN = {
  portfolio: { name: 'this website', url: 'https://kshitijbhatnagar.com/' },
  quote: { name: 'this page', url: '' },
  automations: { name: 'my own automations', url: '/automations/' },
  orbitalspace: { name: 'OrbitalSpace', url: 'https://orbitalspace.in' },
  astrolenz: { name: 'Astrolenz', url: 'https://astrolenz.com' },
  hapnin: { name: 'Hapnin', url: 'https://hapnin.city' },
  videonote: { name: 'VideoNote', url: 'https://videonote.in' },
  'habit-tracker': { name: 'Habit Tracker', url: 'https://habittracker.in' },
  'therapy-site': { name: 'Shivantika Saxena', url: 'https://therapy-site-ten.vercel.app' },
  buskers: { name: 'Buskers', url: 'https://www.buskers.in' },
  'gaussian-visualizer': { name: 'Gaussian Visualizer', url: '/gaussian-visualizer' },
};
