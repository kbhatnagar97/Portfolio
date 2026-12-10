// The marks the games paint, one row each: generated on 2026-12-10 from the replica pack manifest, kept by hand since.
// Swap a mark by replacing public/race/brands/<file> and keeping the id (README.md).

export type TBrandKind = 'series' | 'team' | 'car-sponsor' | 'trackside' | 'tyre';

/** Where a mark is painted: a rival by its code, every rival, the player's RB22, its driver, or a place on a track. */
export type TBrandUsage =
  | `rival:${string}`
  | 'monaco-boards'
  | 'monaco-boards-pre-2025'
  | 'monaco-gantry'
  | 'rb22'
  | 'rb22-driver-helmet'
  | 'rb22-driver-suit'
  | 'tyres'
  | 'vegas-barriers'
  | 'vegas-boards'
  | 'vegas-bridges'
  | 'vegas-gantry'
  | 'vegas-grandstands'
  | 'vegas-pit-building'
  | 'vegas-runoff-paint'
  | 'vegas-sphere';

export interface IBrandRow {
  readonly id: string;
  readonly name: string;
  readonly file: string; // in public/race/brands
  readonly kind: TBrandKind;
  readonly aspect: number; // the file's width over height
  readonly colours: readonly string[]; // the fills read from the file
  readonly usedOn: readonly TBrandUsage[];
  readonly credit: string; // the file's licence and source page
}

export const BRANDS = [
  {
    id: '1password', name: '1Password', file: '1password.svg', kind: 'car-sponsor', aspect: 5.218,
    colours: ['#1A285F', '#FFFFFF'],
    usedOn: ['rb22', 'rival:HAD'],
    credit: '1Password: Public domain, https://commons.wikimedia.org/wiki/File:1Password_wordmark_blue_2023.svg',
  },
  {
    id: 'at-t', name: 'AT&T', file: 'at-t.svg', kind: 'car-sponsor', aspect: 2.433,
    colours: ['#00A8E0'],
    usedOn: ['rb22', 'rival:HAD'],
    credit: 'AT&T: Public domain, https://commons.wikimedia.org/wiki/File:AT%26T_logo_2016.svg',
  },
  {
    id: 'avatrade', name: 'AvaTrade', file: 'avatrade.svg', kind: 'car-sponsor', aspect: 2.628,
    colours: ['#FFFFFF'],
    usedOn: ['rb22', 'rival:HAD'],
    credit: 'AvaTrade: trademark (official team partner logo), https://www.redbullracing.com/int-en/cars/rb22',
  },
  {
    id: 'bwt', name: 'BWT', file: 'bwt.webp', kind: 'car-sponsor', aspect: 2.929,
    colours: ['#081848', '#F888B8'],
    usedOn: ['rival:GAS', 'rival:COL'],
    credit: 'BWT: Public domain, https://commons.wikimedia.org/wiki/File:BWT_Logo_2024.svg',
  },
  {
    id: 'carlyle', name: 'Carlyle', file: 'carlyle.svg', kind: 'car-sponsor', aspect: 4.664,
    colours: ['#00538E'],
    usedOn: ['rb22', 'rival:HAD'],
    credit: 'Carlyle: Public domain, https://commons.wikimedia.org/wiki/File:The_Carlyle_Group_logo.svg',
  },
  {
    id: 'cash-app', name: 'Cash App', file: 'cash-app.svg', kind: 'car-sponsor', aspect: 1,
    colours: ['#FFFFFF', '#00D632'],
    usedOn: ['rival:LIN', 'rival:LAW'],
    credit: 'Cash App: Public domain, https://commons.wikimedia.org/wiki/File:Square_Cash_app_logo.svg',
  },
  {
    id: 'castore', name: 'Castore', file: 'castore.svg', kind: 'car-sponsor', aspect: 1.333,
    colours: ['#FFFFFF'],
    usedOn: ['rb22-driver-suit'],
    credit: 'Castore: trademark (official team partner logo), https://www.redbullracing.com/int-en/cars/rb22',
  },
  {
    id: 'clear', name: 'CLEAR', file: 'clear.svg', kind: 'car-sponsor', aspect: 3.296,
    colours: ['#FFFFFF'],
    usedOn: ['rb22', 'rival:HAD'],
    credit: 'CLEAR: trademark (official team partner logo), https://www.redbullracing.com/int-en/cars/rb22',
  },
  {
    id: 'damac', name: 'DAMAC Properties', file: 'damac.svg', kind: 'car-sponsor', aspect: 8.184,
    colours: ['#FFFFFF'],
    usedOn: ['rb22', 'rival:HAD'],
    credit: 'DAMAC Properties: trademark (official team partner logo), https://www.redbullracing.com/int-en/cars/rb22',
  },
  {
    id: 'ford', name: 'Ford', file: 'ford.svg', kind: 'car-sponsor', aspect: 2.778,
    colours: ['#FFFFFF', '#064A93', '#00095B'],
    usedOn: ['rb22', 'rival:HAD', 'rival:LIN', 'rival:LAW', 'rb22-driver-helmet'],
    credit: 'Ford: Public domain, https://commons.wikimedia.org/wiki/File:Ford_logo_flat.svg',
  },
  {
    id: 'ford-racing', name: 'Ford Racing', file: 'ford-racing.svg', kind: 'car-sponsor', aspect: 2.009,
    colours: ['#FFFFFF'],
    usedOn: ['rb22', 'rival:HAD', 'rb22-driver-suit'],
    credit: 'Ford Racing: trademark (official team partner logo), https://www.redbullracing.com/int-en/cars/rb22',
  },
  {
    id: 'gate', name: 'Gate', file: 'gate.svg', kind: 'car-sponsor', aspect: 3.849,
    colours: ['#FFFFFF'],
    usedOn: ['rb22-driver-suit', 'rb22'],
    credit: 'Gate: trademark (official team partner logo), https://www.redbullracing.com/int-en/cars/rb22',
  },
  {
    id: 'google-gemini', name: 'Google Gemini', file: 'google-gemini.svg', kind: 'car-sponsor', aspect: 4.431,
    colours: ['#00B95C', '#FC413D', '#3186FF', '#4893FC', '#FFFFFF'],
    usedOn: ['rival:NOR'],
    credit: 'Google Gemini: Public domain, https://commons.wikimedia.org/wiki/File:Google_Gemini_logo_2025.svg',
  },
  {
    id: 'hard-rock', name: 'Hard Rock', file: 'hard-rock.svg', kind: 'car-sponsor', aspect: 1.705,
    colours: ['#FFFFFF'],
    usedOn: ['rb22', 'rival:HAD'],
    credit: 'Hard Rock: trademark (official team partner logo), https://www.redbullracing.com/int-en/cars/rb22',
  },
  {
    id: 'hexagon', name: 'Hexagon', file: 'hexagon.svg', kind: 'car-sponsor', aspect: 3.556,
    colours: ['#000000'],
    usedOn: ['rb22', 'rival:HAD'],
    credit: 'Hexagon: Fair use (non-free logo, fair use on en.wikipedia), https://en.wikipedia.org/wiki/File:Hexagon_AB_Logo.svg',
  },
  {
    id: 'hp', name: 'HP', file: 'hp.svg', kind: 'car-sponsor', aspect: 1,
    colours: ['#0096D6'],
    usedOn: ['rival:LEC', 'rival:HAM'],
    credit: 'HP: Public domain, https://commons.wikimedia.org/wiki/File:HP_logo_2012.svg',
  },
  {
    id: 'ibm', name: 'IBM', file: 'ibm.svg', kind: 'car-sponsor', aspect: 2.68,
    colours: ['#1F70C1'],
    usedOn: ['rival:LEC', 'rival:HAM'],
    credit: 'IBM: Public domain, https://commons.wikimedia.org/wiki/File:IBM_logo.svg',
  },
  {
    id: 'indeed', name: 'Indeed', file: 'indeed.svg', kind: 'car-sponsor', aspect: 3.715,
    colours: ['#003A9B'],
    usedOn: ['rb22', 'rival:HAD'],
    credit: 'Indeed: Public domain, https://commons.wikimedia.org/wiki/File:Indeed_logo.svg',
  },
  {
    id: 'mastercard', name: 'Mastercard', file: 'mastercard.svg', kind: 'car-sponsor', aspect: 1.618,
    colours: ['#EB001B', '#F79E1B', '#FF5F00'],
    usedOn: ['rival:NOR'],
    credit: 'Mastercard: Public domain, https://commons.wikimedia.org/wiki/File:Mastercard_2019_logo.svg',
  },
  {
    id: 'mercedes-benz', name: 'Mercedes-Benz', file: 'mercedes-benz.webp', kind: 'car-sponsor', aspect: 3.95,
    colours: ['#131822', '#FFFFFF', '#B7BABC', '#353C44', '#5F6469'],
    usedOn: ['rival:RUS', 'rival:ANT', 'rival:NOR', 'rival:GAS', 'rival:COL'],
    credit: 'Mercedes-Benz: Public domain, https://commons.wikimedia.org/wiki/File:Mercedes-Benz_Logo_2010.svg',
  },
  {
    id: 'mercedes-star', name: 'Mercedes-Benz star', file: 'mercedes-star.webp', kind: 'car-sponsor', aspect: 1,
    colours: ['#131822', '#FFFFFF', '#B7BABC', '#353C44', '#5F6469'],
    usedOn: ['rival:RUS', 'rival:ANT'],
    credit: 'Mercedes-Benz star: Public domain, https://commons.wikimedia.org/wiki/File:Mercedes-Benz_Logo_2010.svg',
  },
  {
    id: 'mobil', name: 'Mobil', file: 'mobil.svg', kind: 'car-sponsor', aspect: 3.278,
    colours: ['#ED1B2D', '#006BB6'],
    usedOn: ['rb22', 'rival:HAD'],
    credit: 'Mobil: Public domain, https://commons.wikimedia.org/wiki/File:Mobil_logo.svg',
  },
  {
    id: 'mobil-1', name: 'Mobil 1', file: 'mobil-1.svg', kind: 'car-sponsor', aspect: 4.666,
    colours: ['#FFFFFF'],
    usedOn: ['rb22', 'rival:HAD', 'rb22-driver-suit'],
    credit: 'Mobil 1: trademark (official team partner logo), https://www.redbullracing.com/int-en/cars/rb22',
  },
  {
    id: 'okx', name: 'OKX', file: 'okx.svg', kind: 'car-sponsor', aspect: 3.563,
    colours: ['#000000'],
    usedOn: ['rival:NOR'],
    credit: 'OKX: Public domain, https://commons.wikimedia.org/wiki/File:OKX_logo.svg',
  },
  {
    id: 'oracle', name: 'Oracle', file: 'oracle.svg', kind: 'car-sponsor', aspect: 7.7,
    colours: ['#C74634'],
    usedOn: ['rb22', 'rival:HAD', 'rb22-driver-suit', 'vegas-sphere'],
    credit: 'Oracle: Public domain, https://commons.wikimedia.org/wiki/File:Oracle_logo.svg',
  },
  {
    id: 'pepe-jeans', name: 'Pepe Jeans', file: 'pepe-jeans.svg', kind: 'car-sponsor', aspect: 3.484,
    colours: ['#FFFFFF'],
    usedOn: ['rb22', 'rival:HAD'],
    credit: 'Pepe Jeans: trademark (official team partner logo), https://www.redbullracing.com/int-en/cars/rb22',
  },
  {
    id: 'petronas', name: 'Petronas', file: 'petronas.svg', kind: 'car-sponsor', aspect: 0.975,
    colours: ['#000000', '#00A89C'],
    usedOn: ['rival:RUS', 'rival:ANT'],
    credit: 'Petronas: Public domain, https://commons.wikimedia.org/wiki/File:Petronas_2013_logo.svg',
  },
  {
    id: 'ray-ban', name: 'Ray-Ban', file: 'ray-ban.svg', kind: 'car-sponsor', aspect: 1.858,
    colours: ['#ED1D24'],
    usedOn: ['rival:LEC', 'rival:HAM'],
    credit: 'Ray-Ban: Public domain, https://commons.wikimedia.org/wiki/File:Ray-Ban_logo.svg',
  },
  {
    id: 'red-bull', name: 'Red Bull', file: 'red-bull.svg', kind: 'car-sponsor', aspect: 4.129,
    colours: ['#D2003C'],
    usedOn: ['rb22', 'rival:HAD', 'rival:LIN', 'rival:LAW', 'rb22-driver-suit', 'rb22-driver-helmet', 'vegas-sphere'],
    credit: 'Red Bull: Public domain, https://commons.wikimedia.org/wiki/File:Logo_of_Red_bull.svg',
  },
  {
    // faces left, toward the nose on the car's left side: mirror it (flip u) on the right side so it charges forward
    id: 'red-bull-bull', name: 'Red Bull charging bull', file: 'red-bull-bull.svg', kind: 'car-sponsor', aspect: 1.773,
    colours: ['#EA1D2D', '#FFFFFF'],
    usedOn: ['rb22', 'rb22-driver-helmet', 'rb22-driver-suit'],
    credit: 'Red Bull charging bull: trademark (official team site file), https://www.redbullracing.com/int-en/cars/rb22',
  },
  {
    id: 'red-bull-bulls', name: 'Red Bull emblem', file: 'red-bull-bulls.svg', kind: 'car-sponsor', aspect: 2.601,
    colours: ['#EA1D2D', '#FCD700', '#FFFFFF'],
    usedOn: ['rb22', 'rb22-driver-suit', 'rb22-driver-helmet'],
    credit: 'Red Bull emblem: trademark (official team site file), https://www.redbullracing.com/int-en/cars/rb22',
  },
  {
    id: 'revolut', name: 'Revolut', file: 'revolut.svg', kind: 'car-sponsor', aspect: 4.531,
    colours: ['#000000'],
    usedOn: ['rival:HUL'],
    credit: 'Revolut: Public domain, https://commons.wikimedia.org/wiki/File:Revolut_logo.svg',
  },
  {
    id: 'rokt', name: 'Rokt', file: 'rokt.svg', kind: 'car-sponsor', aspect: 3.571,
    colours: ['#FFFFFF'],
    usedOn: ['rb22', 'rival:HAD', 'rb22-driver-suit'],
    credit: 'Rokt: trademark (official team partner logo), https://www.redbullracing.com/int-en/cars/rb22',
  },
  {
    id: 'shell', name: 'Shell', file: 'shell.svg', kind: 'car-sponsor', aspect: 1.079,
    colours: ['#FFCD00', '#DA291C'],
    usedOn: ['rival:LEC', 'rival:HAM'],
    credit: 'Shell: Fair use (non-free logo, fair use on en.wikipedia), https://en.wikipedia.org/wiki/File:Shell_logo.svg',
  },
  {
    id: 'siemens', name: 'Siemens', file: 'siemens.svg', kind: 'car-sponsor', aspect: 6.289,
    colours: ['#009999'],
    usedOn: ['rb22', 'rival:HAD'],
    credit: 'Siemens: Public domain, https://commons.wikimedia.org/wiki/File:Siemens_AG_logo.svg',
  },
  {
    id: 'unicredit', name: 'UniCredit', file: 'unicredit.svg', kind: 'car-sponsor', aspect: 5.056,
    colours: ['#000000', '#E2001A', '#FFFFFF'],
    usedOn: ['rival:LEC', 'rival:HAM'],
    credit: 'UniCredit: Public domain, https://commons.wikimedia.org/wiki/File:Unicredit_logo.svg',
  },
  {
    id: 'visa', name: 'Visa', file: 'visa.svg', kind: 'car-sponsor', aspect: 3.08,
    colours: ['#1434CB'],
    usedOn: ['rb22', 'rival:HAD', 'rival:LIN', 'rival:LAW'],
    credit: 'Visa: Public domain, https://commons.wikimedia.org/wiki/File:Visa_Inc._logo_(2021%E2%80%93present).svg',
  },
  {
    id: 'f1', name: 'F1', file: 'f1.svg', kind: 'series', aspect: 4,
    colours: ['#DE1101'],
    usedOn: ['vegas-gantry', 'vegas-pit-building', 'vegas-boards', 'vegas-sphere', 'vegas-bridges', 'monaco-boards', 'monaco-gantry', 'rb22-driver-suit'],
    credit: 'F1: Public domain, https://commons.wikimedia.org/wiki/File:Formula_One_logo.svg',
  },
  {
    id: 'fia', name: 'FIA', file: 'fia.svg', kind: 'series', aspect: 1.47,
    colours: ['#003063', '#FFFFFF'],
    usedOn: ['rb22', 'rival:all', 'vegas-boards', 'monaco-boards'],
    credit: 'FIA: Public domain, https://commons.wikimedia.org/wiki/File:F%C3%A9d%C3%A9ration_Internationale_de_l%27Automobile_wordmark.svg',
  },
  {
    id: 'alpine-f1', name: 'BWT Alpine F1 Team', file: 'alpine-f1.webp', kind: 'team', aspect: 1.936,
    colours: ['#F888B8', '#F8F8F8', '#080808', '#989898'],
    usedOn: ['rival:GAS', 'rival:COL'],
    credit: 'BWT Alpine F1 Team: Public domain, https://commons.wikimedia.org/wiki/File:BWT_Alpine_F1_Team_Logo.png',
  },
  {
    id: 'audi', name: 'Audi', file: 'audi.svg', kind: 'team', aspect: 2.832,
    colours: ['#000000'],
    usedOn: ['rival:HUL'],
    credit: 'Audi: Public domain, https://commons.wikimedia.org/wiki/File:Audi-Logo_2016.svg',
  },
  {
    id: 'mclaren', name: 'McLaren', file: 'mclaren.webp', kind: 'team', aspect: 6.772,
    colours: ['#080808', '#F89808'],
    usedOn: ['rival:NOR'],
    credit: 'McLaren: Public domain, https://commons.wikimedia.org/wiki/File:Mclaren_Logo_2021.svg',
  },
  {
    id: 'mercedes-amg-petronas-f1', name: 'Mercedes-AMG Petronas F1 Team', file: 'mercedes-amg-petronas-f1.svg', kind: 'team', aspect: 0.906,
    colours: ['#00B1A9'],
    usedOn: ['rival:RUS', 'rival:ANT'],
    credit: 'Mercedes-AMG Petronas F1 Team: Public domain, https://commons.wikimedia.org/wiki/File:Mercedes-AMG_Petronas_F1_Team_logo_(2026).svg',
  },
  {
    id: 'racing-bulls', name: 'Visa Cash App Racing Bulls', file: 'racing-bulls.svg', kind: 'team', aspect: 3,
    colours: ['#1334C9', '#FFFFFF', '#48AD47', '#8B8F91'],
    usedOn: ['rival:LIN', 'rival:LAW'],
    credit: 'Visa Cash App Racing Bulls: Fair use (non-free logo, fair use on en.wikipedia), https://en.wikipedia.org/wiki/File:VCARB_F1_logo.svg',
  },
  {
    id: 'red-bull-racing', name: 'Oracle Red Bull Racing', file: 'red-bull-racing.svg', kind: 'team', aspect: 2.149,
    colours: ['#EA1D2D', '#FFFFFF', '#FCD700'],
    usedOn: ['rb22', 'rival:HAD', 'vegas-sphere', 'vegas-pit-building'],
    credit: 'Oracle Red Bull Racing: trademark (official team site file), https://www.redbullracing.com/int-en/cars/rb22',
  },
  {
    id: 'scuderia-ferrari-hp', name: 'Scuderia Ferrari HP', file: 'scuderia-ferrari-hp.svg', kind: 'team', aspect: 2.502,
    colours: ['#D02F28', '#1D1D1B', '#AD3A2B', '#008B47', '#4494CF'],
    usedOn: ['rival:LEC', 'rival:HAM'],
    credit: 'Scuderia Ferrari HP: Fair use (non-free logo, fair use on en.wikipedia), https://en.wikipedia.org/wiki/File:Scuderia_Ferrari_HP_logo_24.svg',
  },
  {
    id: 'american-express', name: 'American Express', file: 'american-express.svg', kind: 'trackside', aspect: 1.002,
    colours: ['#016FD0', '#FFFFFF'],
    usedOn: ['vegas-boards', 'monaco-boards'],
    credit: 'American Express: Public domain, https://commons.wikimedia.org/wiki/File:American_Express_logo_(2018).svg',
  },
  {
    id: 'aramco', name: 'Aramco', file: 'aramco.webp', kind: 'trackside', aspect: 3.553,
    colours: ['#59595E', '#0DA7E9', '#73C52A', '#0CAAEB', '#0CABEC'],
    usedOn: ['vegas-boards', 'monaco-boards'],
    credit: 'Aramco: Fair use (non-free logo, fair use on en.wikipedia), https://en.wikipedia.org/wiki/File:Saudi_Aramco_logo.svg',
  },
  {
    id: 'aramco-wordmark', name: 'Aramco wordmark', file: 'aramco-wordmark.svg', kind: 'trackside', aspect: 5.841,
    colours: ['#59595E'],
    usedOn: ['vegas-barriers', 'vegas-boards'],
    credit: 'Aramco wordmark: Fair use (non-free logo, fair use on en.wikipedia), https://en.wikipedia.org/wiki/File:Saudi_Aramco_logo.svg',
  },
  {
    id: 'aws', name: 'AWS', file: 'aws.svg', kind: 'trackside', aspect: 1.67,
    colours: ['#252F3E', '#FF9900'],
    usedOn: ['vegas-boards', 'monaco-boards'],
    credit: 'AWS: Apache License 2.0, https://commons.wikimedia.org/wiki/File:Amazon_Web_Services_Logo.svg',
  },
  {
    id: 'crypto-com', name: 'Crypto.com', file: 'crypto-com.svg', kind: 'trackside', aspect: 5.209,
    colours: ['#FFFFFF', '#03316C', '#002E73'],
    usedOn: ['vegas-boards', 'monaco-boards'],
    credit: 'Crypto.com: PD, https://en.wikipedia.org/wiki/File:Crypto.com_logo.svg',
  },
  {
    id: 'dhl', name: 'DHL', file: 'dhl.svg', kind: 'trackside', aspect: 4.531,
    colours: ['#FECC00', '#D50029'],
    usedOn: ['vegas-boards', 'monaco-boards'],
    credit: 'DHL: Public domain, https://commons.wikimedia.org/wiki/File:DHL_Logo.svg',
  },
  {
    id: 'globant', name: 'Globant', file: 'globant.webp', kind: 'trackside', aspect: 5.079,
    colours: ['#080808', '#B8D838', '#C8D838'],
    usedOn: ['vegas-boards', 'monaco-boards'],
    credit: 'Globant: CC BY-SA 4.0, https://commons.wikimedia.org/wiki/File:Globant_Logo.svg',
  },
  {
    id: 'heineken', name: 'Heineken', file: 'heineken.svg', kind: 'trackside', aspect: 5.632,
    colours: ['#00A650', '#FF0000'],
    usedOn: ['rb22', 'rival:HAD', 'vegas-gantry', 'vegas-boards', 'vegas-grandstands', 'monaco-boards'],
    credit: 'Heineken: Public domain, https://commons.wikimedia.org/wiki/File:Heineken_logo.svg',
  },
  {
    id: 'las-vegas-lvcva', name: 'Las Vegas', file: 'las-vegas-lvcva.svg', kind: 'trackside', aspect: 1.534,
    colours: ['#000000'],
    usedOn: ['vegas-boards', 'vegas-barriers'],
    credit: 'Las Vegas: Public domain, https://commons.wikimedia.org/wiki/File:Las_Vegas_Convention_and_Visitors_Authority_Logo.svg',
  },
  {
    id: 'lenovo', name: 'Lenovo', file: 'lenovo.svg', kind: 'trackside', aspect: 3,
    colours: ['#FFFFFF', '#E42022'],
    usedOn: ['vegas-boards', 'monaco-boards'],
    credit: 'Lenovo: Public domain, https://commons.wikimedia.org/wiki/File:Lenovo_(2015).svg',
  },
  {
    id: 'liqui-moly', name: 'Liqui Moly', file: 'liqui-moly.svg', kind: 'trackside', aspect: 1.531,
    colours: ['#FFFFFF', '#D9261C', '#00458F'],
    usedOn: ['vegas-boards', 'monaco-boards'],
    credit: 'Liqui Moly: Public domain, https://commons.wikimedia.org/wiki/File:Liqui-moly.svg',
  },
  {
    id: 'louis-vuitton', name: 'Louis Vuitton', file: 'louis-vuitton.svg', kind: 'trackside', aspect: 9.225,
    colours: ['#000000'],
    usedOn: ['monaco-boards', 'monaco-gantry', 'vegas-boards'],
    credit: 'Louis Vuitton: Public domain, https://commons.wikimedia.org/wiki/File:Louis_Vuitton_logo.svg',
  },
  {
    id: 'lvmh', name: 'LVMH', file: 'lvmh.svg', kind: 'trackside', aspect: 3.427,
    colours: ['#000000'],
    usedOn: ['monaco-boards', 'vegas-boards'],
    credit: 'LVMH: Public domain, https://commons.wikimedia.org/wiki/File:LVMH_wordmark.svg',
  },
  {
    id: 'mcdonalds', name: 'McDonald\'s', file: 'mcdonalds.svg', kind: 'trackside', aspect: 1.143,
    colours: ['#FFCC00'],
    usedOn: ['vegas-boards'],
    credit: 'McDonald\'s: Public domain, https://commons.wikimedia.org/wiki/File:McDonald%27s_Golden_Arches.svg',
  },
  {
    id: 'moet-chandon', name: 'Moët & Chandon', file: 'moet-chandon.webp', kind: 'trackside', aspect: 2.667,
    colours: ['#080808', '#E8C888', '#F8D898', '#F8E8A8'],
    usedOn: ['monaco-boards', 'vegas-boards'],
    credit: 'Moët & Chandon: Public domain, https://commons.wikimedia.org/wiki/File:Logo_Mo%C3%ABt_%26_Chandon.svg',
  },
  {
    id: 'msc', name: 'MSC Cruises', file: 'msc.webp', kind: 'trackside', aspect: 2.778,
    colours: ['#080838'],
    usedOn: ['vegas-boards', 'monaco-boards'],
    credit: 'MSC Cruises: Public domain, https://commons.wikimedia.org/wiki/File:MSC_Cruises_Logo.png',
  },
  {
    id: 'paramount-plus', name: 'Paramount+', file: 'paramount-plus.svg', kind: 'trackside', aspect: 1.607,
    colours: ['#0064FF'],
    usedOn: ['vegas-boards'],
    credit: 'Paramount+: Public domain, https://commons.wikimedia.org/wiki/File:Paramount_Plus.svg',
  },
  {
    id: 'peloton', name: 'Peloton', file: 'peloton.svg', kind: 'trackside', aspect: 3.587,
    colours: ['#181A1D'],
    usedOn: ['vegas-boards'],
    credit: 'Peloton: Fair use (non-free logo, fair use on en.wikipedia), https://en.wikipedia.org/wiki/File:Peloton_(company)_logo.svg',
  },
  {
    id: 'qatar-airways', name: 'Qatar Airways', file: 'qatar-airways.svg', kind: 'trackside', aspect: 3.544,
    colours: ['#747F8A', '#505967', '#5C0632'],
    usedOn: ['vegas-boards', 'monaco-boards'],
    credit: 'Qatar Airways: Fair use (non-free logo, fair use on en.wikipedia), https://en.wikipedia.org/wiki/File:Qatar_Airways_Logo.svg',
  },
  {
    id: 'redfin', name: 'Redfin', file: 'redfin.webp', kind: 'trackside', aspect: 2.169,
    colours: ['#F8F8F8', '#D83848', '#181818', '#D82838'],
    usedOn: ['vegas-boards', 'vegas-sphere'],
    credit: 'Redfin: Public domain, https://commons.wikimedia.org/wiki/File:Redfin_Company_Logo.png',
  },
  {
    id: 'rocket-mortgage', name: 'Rocket Mortgage', file: 'rocket-mortgage.webp', kind: 'trackside', aspect: 3.616,
    colours: ['#D83848'],
    usedOn: ['vegas-boards', 'vegas-sphere'],
    credit: 'Rocket Mortgage: Public domain, https://commons.wikimedia.org/wiki/File:Rocket_Mortgage_2025.svg',
  },
  {
    id: 'rolex', name: 'Rolex', file: 'rolex.webp', kind: 'trackside', aspect: 1.778,
    colours: ['#085838', '#A87818'],
    usedOn: ['monaco-boards-pre-2025'],
    credit: 'Rolex: Public domain, https://commons.wikimedia.org/wiki/File:Logo_da_Rolex.png',
  },
  {
    id: 'salesforce', name: 'Salesforce', file: 'salesforce.svg', kind: 'trackside', aspect: 1.429,
    colours: ['#FFFFFE', '#FFFFFF', '#00A1E0'],
    usedOn: ['vegas-boards', 'monaco-boards'],
    credit: 'Salesforce: Public domain, https://commons.wikimedia.org/wiki/File:Salesforce.com_logo.svg',
  },
  {
    id: 'santander', name: 'Santander', file: 'santander.svg', kind: 'trackside', aspect: 5.74,
    colours: ['#EA1D25'],
    usedOn: ['vegas-boards', 'monaco-boards'],
    credit: 'Santander: Public domain, https://commons.wikimedia.org/wiki/File:Banco_Santander_Logotipo.svg',
  },
  {
    id: 'standard-chartered', name: 'Standard Chartered', file: 'standard-chartered.svg', kind: 'trackside', aspect: 2.545,
    colours: ['#38D200', '#0473EA', '#525355'],
    usedOn: ['vegas-sphere', 'vegas-boards'],
    credit: 'Standard Chartered: Public domain, https://commons.wikimedia.org/wiki/File:Standard_Chartered_(2021).svg',
  },
  {
    id: 't-mobile', name: 'T-Mobile', file: 't-mobile.svg', kind: 'trackside', aspect: 4.863,
    colours: ['#E20074'],
    usedOn: ['vegas-bridges', 'vegas-grandstands', 'vegas-sphere'],
    credit: 'T-Mobile: Public domain, https://commons.wikimedia.org/wiki/File:T-Mobile_US_Logo_2022_RGB_Magenta_on_Transparent.svg',
  },
  {
    id: 'tag-heuer', name: 'TAG Heuer', file: 'tag-heuer.webp', kind: 'trackside', aspect: 1.156,
    colours: ['#FFFFFF', '#024C91', '#000000', '#008C5C', '#EB192E'],
    usedOn: ['rb22', 'rival:HAD', 'rb22-driver-suit', 'vegas-boards', 'vegas-runoff-paint', 'monaco-boards', 'vegas-barriers'],
    credit: 'TAG Heuer: Public domain, https://commons.wikimedia.org/wiki/File:TAG_Heuer_Logo.svg',
  },
  {
    id: 'ubs', name: 'UBS', file: 'ubs.svg', kind: 'trackside', aspect: 2.729,
    colours: ['#E60000'],
    usedOn: ['monaco-boards'],
    credit: 'UBS: Fair use (non-free logo, fair use on en.wikipedia), https://en.wikipedia.org/wiki/File:UBS_Logo.svg',
  },
  {
    id: 'pirelli', name: 'Pirelli', file: 'pirelli.svg', kind: 'tyre', aspect: 3.835,
    colours: ['#ED1C24', '#FEE102'],
    usedOn: ['rb22', 'rival:all', 'rb22-driver-suit', 'vegas-boards', 'monaco-boards', 'tyres'],
    credit: 'Pirelli: Public domain, https://commons.wikimedia.org/wiki/File:Pirelli_-_logo_full_(Italy,_1997).svg',
  },
] as const satisfies readonly IBrandRow[];
