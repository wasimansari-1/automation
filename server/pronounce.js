// TTS ke liye text ko bolne layak banata hai: English naam aur short form Devanagari mein, warna awaz unhe angrezi lehje mein tod deti hai.
const WORDS = {
  rahul: 'राहुल', deepanshu: 'दीपांशु', anil: 'अनिल', himanshu: 'हिमांशु', mukesh: 'मुकेश', khan: 'ख़ान', imran: 'इमरान', hitesh: 'हितेश', ritesh: 'रितेश', bhanu: 'भानु', pratham: 'प्रथम', wasim: 'वसीम',
  arjun: 'अर्जुन', priya: 'प्रिया', rajesh: 'राजेश', neha: 'नेहा', kabir: 'कबीर',
  vikrant: 'विक्रांत', prerna: 'प्रेरणा', varun: 'वरुण', saloni: 'सलोनी',
  crm: 'सी आर एम', ai: 'ए आई', api: 'ए पी आई', tks: 'टी के एस', cs: 'सी एस', prt: 'पी आर टी', claude: 'क्लॉड', meta: 'मेटा', whatsapp: 'व्हाट्सऐप', facebook: 'फ़ेसबुक', instagram: 'इंस्टाग्राम', google: 'गूगल',
  chimney: 'चिमनी', chimneysolution: 'चिमनी सॉल्यूशन', solution: 'सॉल्यूशन', solutions: 'सॉल्यूशंस', service: 'सर्विस', lead: 'लीड', leads: 'लीड्स', new: 'न्यू', offer: 'ऑफ़र', ad: 'ऐड', ads: 'ऐड्स', campaign: 'कैंपेन', call: 'कॉल', key: 'की',
  jan: 'जनवरी', feb: 'फ़रवरी', mar: 'मार्च', apr: 'अप्रैल', may: 'मई', jun: 'जून', jul: 'जुलाई', aug: 'अगस्त', sep: 'सितंबर', oct: 'अक्टूबर', nov: 'नवंबर', dec: 'दिसंबर', december: 'दिसंबर',
  delhi: 'दिल्ली', noida: 'नोएडा', gurugram: 'गुरुग्राम', gurgaon: 'गुड़गांव', ghaziabad: 'गाज़ियाबाद', faridabad: 'फ़रीदाबाद', nagar: 'नगर', vihar: 'विहार', sector: 'सेक्टर', phase: 'फ़ेज़',
};
export function pronounce(text) {
  return text.normalize('NFC')
    .replace(/(\d)[,](?=\d)/g, '$1').replace(/₹\s*([\d.]+)/g, '$1 रुपये').replace(/%/g, ' प्रतिशत').replace(/(\d)\.(\d)/g, (_, a, b) => `${a} दशमलव ${b}`)
    .replace(/(\d)(?=[A-Za-z])|([A-Za-z])(?=\d)/g, '$& ').replace(/["'“”()[\]_*#|]/g, ' ').replace(/(\S)-(?=\S)/g, '$1 ')
    .replace(/[A-Za-z]+/g, (w) => WORDS[w.toLowerCase()] ?? w).replace(/\s+([,।?!])/g, '$1').replace(/\s+/g, ' ').trim();
}
