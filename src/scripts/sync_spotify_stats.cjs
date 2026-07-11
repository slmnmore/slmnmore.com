const fs = require('fs');
const https = require('https');
const path = require('path');

const artistId = '3qOKTfKJFcaShWmz7uPysQ';
const htmlPath = path.join(__dirname, '../../index.html');

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(data);
        } else {
          reject(new Error(`Failed to load page: status ${res.statusCode}`));
        }
      });
    }).on('error', reject);
  });
}

function requestJson(url, headers = {}) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            resolve(data);
          }
        } else {
          reject(new Error(`Status ${res.statusCode}: ${data}`));
        }
      });
    }).on('error', reject);
  });
}

async function sync() {
  console.log('[Spotify Stats Sync] Fetching artist embed for token...');
  let followers = null;
  let monthlyListeners = null;
  let topCities = null;

  try {
    const artistHtml = await get(`https://open.spotify.com/embed/artist/${artistId}`);
    const matchScript = artistHtml.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (matchScript) {
      const artistData = JSON.parse(matchScript[1]);
      const token = artistData.props.pageProps.state.settings.session.accessToken;
      
      console.log('[Spotify Stats Sync] Token acquired. Querying Spotify GraphQL Overview...');
      const variables = encodeURIComponent(JSON.stringify({
        uri: `spotify:artist:${artistId}`,
        locale: "en"
      }));
      const hash = "433e28d1e949372d3ca3aa6c47975cff428b5dc37b12f5325d9213accadf770a";
      const queryUrl = `https://api-partner.spotify.com/pathfinder/v1/query?operationName=queryArtistOverview&variables=${variables}&extensions=${encodeURIComponent(JSON.stringify({
        persistedQuery: {
          version: 1,
          sha256Hash: hash
        }
      }))}`;

      const res = await requestJson(queryUrl, {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Origin': 'https://open.spotify.com',
        'Referer': 'https://open.spotify.com/'
      });

      if (res && res.data && res.data.artist && res.data.artist.stats) {
        followers = res.data.artist.stats.followers;
        monthlyListeners = res.data.artist.stats.monthlyListeners;
        topCities = res.data.artist.stats.topCities;
        console.log(`[Spotify Stats Sync] Live followers: ${followers}`);
        console.log(`[Spotify Stats Sync] Live monthly listeners: ${monthlyListeners}`);
        if (topCities && topCities.items) {
          console.log(`[Spotify Stats Sync] Live top cities fetched: ${topCities.items.length}`);
        }
      }
    }
  } catch (e) {
    console.warn('[Spotify Stats Sync] Spotify API rate limit reached or blocked. Keeping current numbers.', e.message);
  }

  // Update index.html if we fetched fresh statistics
  if (fs.existsSync(htmlPath)) {
    let htmlContent = fs.readFileSync(htmlPath, 'utf8');
    let updated = false;

    if (followers !== null) {
      const followersFormatted = Number(followers).toLocaleString('en-US');
      htmlContent = htmlContent.replace(/(<div class="stat-number" id="profile-followers-count">)[\d,]+(<\/div>)/i, 
        `$1${followersFormatted}$2`);
      updated = true;
    }

    if (monthlyListeners !== null) {
      const listenersFormatted = Number(monthlyListeners).toLocaleString('en-US');
      htmlContent = htmlContent.replace(/(<div class="stat-number" id="profile-listeners-count">)[\d,]+(<\/div>)/i, 
        `$1${listenersFormatted}$2`);
      updated = true;
    }

    if (topCities && topCities.items) {
      let citiesHtml = '                      <div class="city-title-label">Top Cities</div>\n';
      topCities.items.forEach(item => {
        citiesHtml += `                      <div class="city-item">
                        <span class="city-name">${item.city}, ${item.country}</span>
                        <span class="city-count">${Number(item.numberOfListeners).toLocaleString('en-US')} listeners</span>
                      </div>\n`;
      });
      const regexCities = /(<div class="spotify-cities-list" id="profile-cities-list">)[\s\S]*?(<\/div>\s*<!-- Mobile-Only Social Links inside Profile -->)/i;
      htmlContent = htmlContent.replace(regexCities, `$1\n${citiesHtml}                    $2`);
      updated = true;
    }

    if (updated) {
      fs.writeFileSync(htmlPath, htmlContent);
      console.log('[Spotify Stats Sync] Successfully updated stats inside index.html!');
    }
  }
}

sync();
