const $=id=>document.getElementById(id);
const storage={get(k,f){try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
let place=storage.get('atmos-place',{name:'London',country:'United Kingdom',latitude:51.5085,longitude:-.1257,timezone:'Europe/London'}),data=null,unit=storage.get('atmos-unit','c'),twelve=storage.get('atmos-clock',false),weatherRequest=0,searchRequest=0;
let zone=place.timezone||'Europe/London';try{new Intl.DateTimeFormat('en',{timeZone:zone})}catch{zone='Europe/London'}
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function condition(code,day=true){if(code===0)return[day?'Clear skies':'Clear night',day?'☀':'☾'];if(code<3)return['Partly cloudy',day?'🌤':'☾'];if(code===3)return['Overcast','☁'];if(code<49)return['Misty','≋'];if(code<58)return['Drizzle','☂'];if(code<68)return['Rain','☂'];if(code<78)return['Snow','❄'];if(code<83)return['Rain showers','☂'];if(code<87)return['Snow showers','❄'];return['Thunderstorms','ϟ']}
const temp=n=>n==null?'—':Math.round(unit==='f'?n*9/5+32:n)+'°';
function time(value,opts={}){return new Intl.DateTimeFormat('en-GB',{timeZone:zone,...opts}).format(new Date(value*1000))}
function clock(){window.Atmosphere.update(data,zone);const now=new Date();const parts=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:twelve}).formatToParts(now);const p=t=>parts.find(x=>x.type===t)?.value||'';$('clock').textContent=p('hour')+':'+p('minute');$('seconds').textContent=p('second');$('period').textContent=p('dayPeriod').toUpperCase();$('date').textContent=new Intl.DateTimeFormat('en-GB',{timeZone:zone,weekday:'long',day:'numeric',month:'long'}).format(now);$('timezone').textContent=zone.replaceAll('_',' ').replaceAll('/',' / ');$('clockFormat').textContent=`Switch to ${twelve?'24':'12'}-hour ↗`;const h=Number(new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'numeric',hourCycle:'h23'}).format(now));$('greeting').textContent=h<12?'A FRESH START. A NEW PERSPECTIVE.':h<18?'MAKE TIME FOR THE MOMENT':'SLOW DOWN. LOOK UP.'}
function activityRating(h, i, cycling) {
  const feels = h.apparent_temperature[i], wind = h.wind_speed_10m[i];
  const code = h.weather_code[i], rain = h.precipitation_probability[i];
  if (![feels, wind, code, rain].every(Number.isFinite)) return 'Unknown';
  if (code >= 95 || [56,57,65,66,67,71,73,75,77,82,85,86].includes(code)
      || wind >= (cycling ? 35 : 50) || feels >= (cycling ? 34 : 30) || feels <= -8) return 'Poor';
  if (code >= 45 || rain >= 50 || wind >= (cycling ? 20 : 30)
      || feels < 5 || feels >= (cycling ? 28 : 23)) return 'Mixed';
  return 'Good';
}

const activityNames = ['Running', 'Cycling', 'Gardening', 'Pollen', 'Laundry', 'Stargazing'];
let activeActivity = 0;
function showActivity(step) {
  const index = (activeActivity + step + activityNames.length) % activityNames.length;
  document.querySelector(".activity-periods").style.setProperty("--slide-offset", "clamp(" + (step > 0 ? "48px, 12vw, 140px" : "-140px, -12vw, -48px") + ")");
  activeActivity = index;
  document.querySelectorAll('.activity-slide').forEach((slide, i) => { slide.toggleAttribute("inert", i !== index); });
  $('activity-position').textContent = (index + 1) + ' / ' + activityNames.length;
}
for (const id of ['prev-activity','next-activity']) {
  $(id).onclick = () => showActivity(id === "next-activity" ? 1 : -1);
}
const pollenTypes = ['alder','birch','grass','mugwort','olive','ragweed'];
let pollenForecast = null;
async function loadPollen(location, forecast) {
  const params = new URLSearchParams({latitude:location.latitude, longitude:location.longitude,
    hourly:pollenTypes.map(type => type+'_pollen').join(','), timeformat:'unixtime', forecast_days:3});
  try {
    const result = await json('https://air-quality-api.open-meteo.com/v1/air-quality?'+params);
    if (data !== forecast) return;
    pollenForecast = result.hourly;
    render();
  } catch { /* Weather slides work independently of pollen coverage. */ }
}
function pollenCell(t) {
  const i = pollenForecast?.time?.indexOf(t) ?? -1;
  const counts = pollenTypes.map(type => ({type, value:pollenForecast?.[type+'_pollen']?.[i]}))
    .filter(sample => Number.isFinite(sample.value)).sort((a,b) => b.value-a.value);
  if (!counts.length) return '<small>Unavailable</small>';
  const {type,value} = counts[0];
  const level = value >= 50 ? 'High' : value >= 10 ? 'Moderate' : 'Low';
  return '<small>'+level+' &middot; '+value.toLocaleString(undefined,{maximumFractionDigits:1})+' grains/m&sup3;'+(value ? ' ('+type+')' : '')+'</small>';
}
function outdoorRating(name,h,i) {
  if (name === 'Running' || name === 'Cycling') return activityRating(h,i,name === 'Cycling');
  if (name === 'Stargazing') {
    const cloud = h.cloud_cover[i], code = h.weather_code[i];
    if (![cloud,code].every(Number.isFinite)) return 'Unknown';
    return cloud >= 75 || code >= 45 ? 'Poor' : cloud >= 30 ? 'Mixed' : 'Good';
  }
  const temp=h.temperature_2m[i], wind=h.wind_speed_10m[i], rain=h.precipitation_probability[i], code=h.weather_code[i];
  if (![temp,wind,rain,code].every(Number.isFinite)) return 'Unknown';
  if (name === 'Laundry') {
    const humidity=h.relative_humidity_2m[i];
    if (!Number.isFinite(humidity)) return 'Unknown';
    if (code >= 51 || rain >= 60 || humidity >= 90 || temp <= 0 || wind >= 40) return 'Poor';
    return rain >= 30 || humidity >= 70 || temp < 10 || wind < 5 ? 'Mixed' : 'Good';
  }
  if (temp <= 0 || wind >= 40 || code >= 65 || [56,57].includes(code) || temp >= 33) return 'Poor';
  return rain >= 40 || code >= 51 || wind >= 20 || temp < 6 || temp >= 27 || !h.is_day[i] ? 'Mixed' : 'Good';
}
function renderActivities(h, start) {
  const faces = {Good:'&#x263a;&#xfe0e;', Mixed:'&#x1f610;&#xfe0e;', Poor:'&#x2639;&#xfe0e;', Unknown:'&ndash;'};
  activityNames.forEach(name => {
    const indices = [];
    for (let i=start; i<h.time.length && indices.length<3; i++) {
      if (name !== 'Stargazing' || h.is_day[i] === 0) indices.push(i);
    }
    const rows = indices.map(i => {
      const t=h.time[i];
      const hour = time(t,{weekday:'short',hour:'2-digit',minute:'2-digit',hour12:twelve});
      if (name === 'Pollen') return '<li><span>'+hour+'</span>'+pollenCell(t)+'</li>';
      const rating=outdoorRating(name,h,i);
      const label = {Good:'Good', Mixed:'OKAY', Poor:'Bad', Unknown:'Unknown'}[rating];
      return '<li><span>'+hour+'</span><span class="activity-rating"><span class="activity-icon" data-rating="'+rating+'" aria-hidden="true">'+faces[rating]+'</span>'+label+'</span></li>';
    });
    $(name+'-hours').innerHTML = rows.join('') || '<li>No nighttime hours in forecast</li>';
  });
}
function render(){ $('celsius').classList.toggle('active',unit==='c');$('fahrenheit').classList.toggle('active',unit==='f');$('celsius').setAttribute('aria-pressed',unit==='c');$('fahrenheit').setAttribute('aria-pressed',unit==='f');if(!data)return;const c=data.current,d=data.daily,h=data.hourly,desc=condition(c.weather_code,c.is_day);$('city').textContent=place.name;$('region').textContent=[place.admin1,place.country].filter(Boolean).join(', ');$('temperature').textContent=temp(c.temperature_2m);$('condition').textContent=desc[0];$('weatherIcon').textContent=desc[1];$('feels').textContent=`Feels like ${temp(c.apparent_temperature)} · High ${temp(d.temperature_2m_max[0])} / Low ${temp(d.temperature_2m_min[0])}`;$('wind').textContent=Math.round(c.wind_speed_10m)+' km/h';$('windDirection').textContent=['N','NE','E','SE','S','SW','W','NW'][Math.round(c.wind_direction_10m/45)%8]+' · wind direction';$('humidity').textContent=c.relative_humidity_2m+'%';let start=h.time.findIndex(t=>t>=Date.now()/1000);if(start<0)start=0;renderActivities(h,start);$('rain').textContent=(h.precipitation_probability[start]??0)+'%';$('sunset').textContent=time(d.sunset[0],{hour:'2-digit',minute:'2-digit'});$('sunrise').textContent='Sunrise '+time(d.sunrise[0],{hour:'2-digit',minute:'2-digit'});document.body.className=(c.is_day?'':'night ')+(c.weather_code>=51?'rainy':c.weather_code<3?'clear':'cloudy');$('hourly').innerHTML=h.time.slice(start,start+24).map((t,i)=>{const j=start+i;return `<button type="button" class="hour" data-hour-index="${j}" aria-expanded="false" aria-controls="hourDetails" aria-label="View forecast for ${time(t,{weekday:'short',hour:'2-digit',minute:'2-digit'})}: ${condition(h.weather_code[j],h.is_day[j])[0]}"><span>${time(t,{hour:'2-digit',minute:'2-digit'})}</span><b aria-label="${condition(h.weather_code[j],h.is_day[j])[0]}">${condition(h.weather_code[j],h.is_day[j])[1]}</b><strong>${temp(h.temperature_2m[j])}</strong><small>☂ ${h.precipitation_probability[j]??0}%</small></button>`}).join('');window.HourDetails.setForecast(h,zone,unit,place.name);$('daily').innerHTML=d.time.map((t,i)=>`<article class="day"><span>${i===0?'Today':time(t,{weekday:'short'})}</span><b aria-label="${condition(d.weather_code[i])[0]}">${condition(d.weather_code[i])[1]}</b><strong>${temp(d.temperature_2m_max[i])}</strong><em>${temp(d.temperature_2m_min[i])}</em><small>☂ ${d.precipitation_probability_max[i]??0}%</small></article>`).join('');$('updated').textContent='Weather as of '+time(c.time,{hour:'2-digit',minute:'2-digit'})+' · auto-refresh 5 min';clock()}
async function json(url){const r=await fetch(url,{signal:AbortSignal.timeout(18000)});if(!r.ok)throw new Error('Weather service unavailable');return r.json()}
async function load(next=place){const id=++weatherRequest;$('status').textContent='Updating the forecast…';$('refresh').disabled=true;try{const params=new URLSearchParams({latitude:next.latitude,longitude:next.longitude,current:'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m',hourly:'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m,cloud_cover,weather_code,is_day',daily:'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max',timezone:'auto',timeformat:'unixtime',forecast_days:'7'});const result=await json('https://api.open-meteo.com/v1/forecast?'+params);if(id!==weatherRequest)return;if(!result.current||!result.daily||!result.hourly)throw new Error('Incomplete forecast');data=result;pollenForecast=null;void loadPollen(next,result);zone=result.timezone;place={...next,timezone:zone};storage.set('atmos-place',place);render();$('status').textContent='Live clock · latest available weather';}catch(e){if(id===weatherRequest)$('status').textContent=data?'Could not refresh. Previous weather remains visible. Try Refresh weather.':'Weather couldn’t load. Check your connection and try Refresh weather.'}finally{if(id===weatherRequest)$('refresh').disabled=false}}
$('search').addEventListener('submit',async e=>{e.preventDefault();const q=$('query').value.trim();if(q.length<2)return;const id=++searchRequest;$('results').hidden=false;$('results').innerHTML='<p>Searching the world…</p>';try{const found=await json('https://geocoding-api.open-meteo.com/v1/search?name='+encodeURIComponent(q)+'&count=6&language=en&format=json');if(id!==searchRequest)return;$('results').innerHTML='';if(!found.results?.length){$('results').innerHTML='<p>No places found. Try a nearby city.</p>';return}found.results.forEach(p=>{const b=document.createElement('button');b.type='button';b.textContent=[p.name,p.admin1,p.country].filter(Boolean).join(', ');b.onclick=()=>{$('results').hidden=true;$('query').value='';load(p)};$('results').appendChild(b)})}catch{if(id===searchRequest)$('results').innerHTML='<p>Search unavailable. Please try again.</p>'}});
document.addEventListener('click',e=>{if(!e.target.closest('.toolbar'))$('results').hidden=true});document.addEventListener('keydown',e=>{if(e.key==='Escape')$('results').hidden=true});
$('locate').onclick=()=>{if(!navigator.geolocation){$('status').textContent='Location is unavailable in this browser. Search for a city instead.';return}$('status').textContent='Waiting for your location…';navigator.geolocation.getCurrentPosition(p=>load({name:'Your location',country:`${p.coords.latitude.toFixed(2)}°, ${p.coords.longitude.toFixed(2)}°`,latitude:p.coords.latitude,longitude:p.coords.longitude}),()=>{$('status').textContent='Location access unavailable. Search for your city above.'},{timeout:12000,maximumAge:300000})};
$('celsius').onclick=()=>{unit='c';storage.set('atmos-unit',unit);render()};$('fahrenheit').onclick=()=>{unit='f';storage.set('atmos-unit',unit);render()};$('clockFormat').onclick=()=>{twelve=!twelve;storage.set('atmos-clock',twelve);clock()};$('refresh').onclick=()=>load();window.addEventListener('online',()=>load());document.addEventListener('visibilitychange',()=>{if(!document.hidden){clock();if(data&&Date.now()/1000-data.current.time>300)load()}});$('city').textContent=place.name;$('region').textContent=place.country||'';clock();render();setInterval(clock,1000);setInterval(()=>load(),300000);load();
