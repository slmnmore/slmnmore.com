const https = require('https');

function getHtml(url) {
  return new Promise((resolve, reject) => {
    https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        resolve({ status: res.statusCode, data });
      });
    }).on('error', reject);
  });
}

async function run() {
  const urls = [
    'https://genius.com/Mookigang-and-slmnmore-cycles-lyrics',
    'https://genius.com/Mookigang-slmnmore-and-static-cycles-lyrics',
    'https://genius.com/Mookigang-cycles-lyrics',
    'https://genius.com/Mookigang-static-and-slmnmore-cycles-lyrics'
  ];

  for (let url of urls) {
    console.log('Testing url:', url);
    try {
      const res = await getHtml(url);
      console.log('Status:', res.status, 'Length:', res.data.length);
      if (res.status === 200 && res.data.includes('rip off the bandage')) {
        console.log('FOUND CORRECT GENIUS PAGE!');
        // Write first 1000 chars of lyrics container if found
        // Genius lyrics are typically inside a div with class starting with "Lyrics__Container"
        const matches = res.data.match(/<div class="Lyrics__Container[^>]*>([\s\S]*?)<\/div>/gi) || [];
        console.log(`Found ${matches.length} lyrics containers.`);
        matches.forEach((m, idx) => {
          console.log(`Container ${idx+1}:`);
          console.log(m.replace(/<[^>]*>/g, '\n').substring(0, 1000));
        });
        break;
      }
    } catch (e) {
      console.error('Error testing:', url, e.message);
    }
  }
}

run();
