// Delhi NCR ke ilaakon ke lagbhag (approximate) centre. Sirf calls ko paas-paas group karne ke liye, navigation ke liye nahi.
const P = `
Uttam Nagar|28.621,77.055|bhagwati vihar,110059
Najafgarh|28.609,76.985|110043
Dwarka|28.592,77.046|110075,110078,110077
Janakpuri|28.622,77.088|janak puri,110058
Vikaspuri|28.638,77.071|vikas puri,110018
Tilak Nagar|28.637,77.096|
Rajouri Garden|28.642,77.121|110027
Punjabi Bagh|28.668,77.131|110026
Paschim Vihar|28.669,77.101|110063,110087
Nangloi|28.682,77.067|110041
Kirti Nagar|28.655,77.143|110015
Moti Nagar|28.658,77.147|
Palam|28.590,77.083|110045
Karol Bagh|28.652,77.190|110005
Patel Nagar|28.650,77.170|110008
Paharganj|28.645,77.213|new delhi railway station,shora kothi,110055
Naya Bazar|28.658,77.218|chandni chowk,chandni mahal,110006,dehli-6,delhi-6,delhi 6
Connaught Place|28.632,77.219|110001
Civil Lines|28.681,77.223|110054
Kamla Nagar|28.681,77.204|110007
Kalyan Vihar|28.690,77.198|model town,110009,delhi 9
Adarsh Nagar|28.716,77.171|gtk road,azadpur,110033
Shalimar Bagh|28.717,77.155|110088
Pitampura|28.699,77.138|pritampura,110034,rani bagh,rani bhag
Rohini|28.732,77.113|110085,110089
Samaypur Badli|28.744,77.138|samaypur,110042
Narela|28.853,77.093|110040
Burari|28.756,77.196|110084
Ashok Vihar|28.690,77.176|110052
Shahdara|28.673,77.289|110032
Dilshad Garden|28.681,77.319|110095
Yamuna Vihar|28.700,77.273|110053
Laxmi Nagar|28.630,77.277|lakshmi nagar,110092
Karkardooma|28.649,77.305|hargobind enclave,hargovind enclave
Preet Vihar|28.641,77.295|
Anand Vihar|28.647,77.315|pushpanjali
Patparganj|28.628,77.300|ip extension
Mayur Vihar Phase 1|28.604,77.295|mayur vihar phase-1,mayur vihar,110091
Mayur Vihar Phase 2|28.616,77.306|mayur vihar phase-2
Mayur Vihar Phase 3|28.610,77.336|mayur vihar phase-3
Ghazipur|28.626,77.328|gazipur,110096
Lajpat Nagar|28.568,77.243|lagpat nagar,110024
Kalkaji|28.542,77.259|govind puri,govindpuri,110019
Greater Kailash|28.548,77.238|110048
Hauz Khas|28.549,77.203|110016
Malviya Nagar|28.535,77.210|110017
Saket|28.524,77.213|
Chhatarpur|28.507,77.175|chhatar pur,chattarpur,110074
Mehrauli|28.519,77.178|110030
Vasant Kunj|28.529,77.154|110070
Vasant Vihar|28.561,77.161|110057
R K Puram|28.564,77.178|rk puram,110022
Safdprernag|28.565,77.196|110029
Okhla|28.551,77.281|110020
Jamia Nagar|28.561,77.291|shaheen bagh,110025
Sarita Vihar|28.529,77.291|110076
Badarpur|28.493,77.303|110044
Sangam Vihar|28.501,77.243|110080,110062
Noida Sector 44|28.555,77.339|sector 44 noida
Noida Sector 49|28.562,77.371|noida sec.49,noida sec 49
Noida Sector 62|28.627,77.365|
Noida|28.572,77.349|sector 18
Greater Noida West|28.609,77.436|noida extension,gaur city
Greater Noida|28.474,77.504|
Indirapuram|28.641,77.371|gyan khand,shakti khand,niti khand
Vaishali|28.645,77.340|
Vasundhara|28.661,77.369|
Raj Nagar Extension|28.706,77.430|raj nagar extn
Ghaziabad|28.669,77.438|
Gurugram Sector 53|28.443,77.103|sector 53 , gurgaon,sector 53 gurgaon
Gurugram Sector 79|28.370,76.970|naurangpur,bestech altura
Gurugram|28.459,77.027|gurgaon,sohna road,dlf
Faridabad|28.409,77.318|ballabgarh`;

const places = P.trim().split('\n').flatMap((l) => {
  const [name, ll, alias] = l.split('|');
  const [lat, lng] = ll.split(',').map(Number);
  return [name, ...alias.split(',')].filter(Boolean).map((k) => ({ key: k.trim().toLowerCase(), area: name, lat, lng }));
}).sort((a, b) => b.key.length - a.key.length); // lamba (zyada specific) naam pehle

export function locate(address = '') {
  const s = address.toLowerCase().replace(/\s+/g, ' ');
  return places.find((p) => new RegExp(`(^|[^a-z0-9])${p.key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(s)) || null;
}
export function km(a, b) {
  const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371;
}
/** Nearest-neighbour order: har start try karke sabse chhota rasta. */
export function orderStops(stops) {
  let best = stops, bestKm = Infinity;
  for (let i = 0; i < stops.length; i++) {
    const left = stops.slice(), out = [left.splice(i, 1)[0]];
    let d = 0;
    while (left.length) {
      const from = out.at(-1).geo;
      let j = 0;
      for (let k = 1; k < left.length; k++) if (km(from, left[k].geo) < km(from, left[j].geo)) j = k;
      d += km(from, left[j].geo);
      out.push(left.splice(j, 1)[0]);
    }
    if (d < bestKm) { best = out; bestKm = d; }
  }
  return { stops: best, km: stops.length > 1 ? Math.round(bestKm) : 0 };
}
