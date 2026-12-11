'use strict';
const by = id => document.getElementById(id);
const mode = by('mode'), language = by('language'), input = by('text');
const mic = by('mic'), render = by('render'), player = by('video'), clipInput = by('clipInput');
const status = by('status'), monitor = document.querySelector('.monitor');
const visualSource = by('visualSource'), scenePrompt = by('scenePrompt');
const voiceEngine=by('voiceEngine'), listenVoice=by('listenVoice'), voicePreview=by('voicePreview');
let previewUrl=null, previewToken=null;
const recognitionClass = window.SpeechRecognition || window.webkitSpeechRecognition;
const locales = Object.freeze({en:'en-IN', as:'as-IN', bn:'bn-IN', gu:'gu-IN', hi:'hi-IN',
  kn:'kn-IN', kok:'kok-IN', ml:'ml-IN', mr:'mr-IN', ne:'ne-IN', or:'or-IN',
  pa:'pa-IN', ta:'ta-IN', te:'te-IN', ur:'ur-IN'});
let recognition = null;
let settings = {wanReady:false, neuralVoices:[], translate: false, translationLanguages: ["en"], translationStatus:"checking", indicVoice: true};
const reviewing = () => mode.value === "translate" && language.value !== "en";

function message(text, error = false) {
  status.textContent = text;
  status.dataset.error = String(error);
}

function sourceUpdated() {
  input.disabled = mode.value === 'demo';
  input.maxLength = mode.value === 'script' ? 650 : 500;
  by('actionLabel').textContent = reviewing() ? 'Preview translation' : visualSource.value === 'wan' ? 'Generate video' : 'Render video';
  const hasNeural=(settings.neuralVoices||[]).includes(language.value);
  voiceEngine.options[2].disabled=!hasNeural;
  voiceEngine.options[2].textContent = hasNeural ? 'Neural voice (MMS)' : 'Neural voice (not installed)';
  by('voiceHint').textContent = hasNeural
    ? (voiceEngine.value === 'standard' ? 'Standard voice selected. Choose Neural voice for more natural speech.' : 'Offline neural voice available for this language. Preview before rendering.')
    : 'A neural voice is not installed for this language yet. The standard offline voice may sound robotic.';
  by('wanControls').hidden = visualSource.value !== 'wan';
  by('stockControls').hidden = visualSource.value !== 'stock';
  by('uploadControls').hidden = visualSource.value !== 'upload';
  by('wanStatus').textContent = settings.wanReady
    ? 'Quality mode is the default. Generation can take several minutes and may still miss details in the scene.'
    : 'The free Wan model files are not ready. Sample footage and your own clips are available separately.';
  input.placeholder = mode.value === 'demo'
    ? 'Sample: Bengaluru wakes to a city in motion.'
    : mode.value === 'translate' ? 'Speak or type an English passage.' : 'Type narration in the selected output language.';
  let help = mode.value === 'demo' ? 'A built-in sample is available in every language.'
    : mode.value === 'translate' && language.value !== 'en' && !settings.translate
      ? ({missing:'The translation model is not installed yet. Use a sample or type in the output language.',
          offline:'Ollama is offline. Start it, or type the narration in the output language.',
          'not-configured':'No model is configured. Use a sample or type in the output language.'}[settings.translationStatus]
        || 'Checking the local translation model…')
      : reviewing() && !settings.translationLanguages.includes(language.value)
        ? 'Automatic translation is not available for this language. Write in the output language or use a sample.'
        : 'Review the narration text before rendering.';
  if (!settings.indicVoice && language.value !== 'en') help += ' Install eSpeak NG for this language.';
  by('help').textContent = help;
  if (!recognition) mic.textContent = '◉ Speak ' + (mode.value === 'translate'
    ? 'English' : language.options[language.selectedIndex].textContent.split(' · ')[0]);
}
function clearVoice(){
  voicePreview.pause();
  voicePreview.removeAttribute('src');
  if(previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl=previewToken=null;
  voicePreview.hidden=true;
}
function clearExport() {
  if (player.hidden) return;
  player.pause();
  player.removeAttribute('src');
  player.removeAttribute('poster');
  player.replaceChildren();
  player.load();
  player.hidden = true;
  by('empty').hidden = false;
  by('downloads').hidden = true;
  by('scriptDetails').hidden = true;
  by('credit').hidden = true;
  message('Options changed. Render a new video.');
}
function inputChanged() {
  clearVoice();
  clearExport();
  sourceUpdated();
}
mode.addEventListener('change', inputChanged);
language.addEventListener('change', inputChanged);
input.addEventListener('input', inputChanged);
clipInput.addEventListener('change', clearExport);
visualSource.addEventListener('change', inputChanged);
voiceEngine.addEventListener('change', inputChanged);
scenePrompt.addEventListener('input', clearExport);
by('quickWan').addEventListener('change', clearExport);
by('alternateTake').addEventListener('change', clearExport);
document.querySelector('.looks').addEventListener('change', clearExport);
async function refreshSettings() {
  try {
    const r = await fetch('/api/settings');
    if (r.ok) settings = await r.json();
  } catch (_) { settings.translationStatus = 'offline'; }
  sourceUpdated();
}
refreshSettings();
sourceUpdated();

mic.addEventListener('click', () => {
  if (!recognitionClass) {
    message('This browser doesn’t support speech transcription. Type or paste your script instead.', true);
    mode.value = 'script'; sourceUpdated(); input.focus();
    return;
  }
  if (recognition) { recognition.stop(); return; }
  if (mode.value === 'demo') mode.value = 'script';
  sourceUpdated();
  const session = new recognitionClass();
  recognition = session;
  session.lang = mode.value === 'translate' ? 'en-IN' : locales[language.value]; session.interimResults = false; session.continuous = false;
  session.onstart = () => { mic.textContent = '■ Stop listening'; message('Listening…'); };
  session.onresult = event => {
    clearVoice();
    clearExport();
    input.value = String(event.results[0][0].transcript).trim().slice(0, 500);
    message('Transcript ready. Edit it before rendering.');
  };
  session.onerror = () => message('Microphone transcription was unavailable. You can still type the script.', true);
  session.onend = () => {
    recognition = null;
    mode.disabled = language.disabled = false;
    sourceUpdated();
    render.disabled = false;
    if (status.textContent.startsWith('Listening')) message('No transcript was received. Try again or type a script.');
  };
  render.disabled = mode.disabled = language.disabled = true;
  try { session.start(); }
  catch (_) { recognition = null; render.disabled = mode.disabled = language.disabled = false; sourceUpdated(); message('Could not start the microphone. Type a script instead.', true); }
});

by('form').addEventListener('submit', async event => {
  event.preventDefault();
  if (recognition || render.disabled) return;
  if (mode.value !== 'demo' && !input.value.trim()) {
    message('Enter or record a narration first.', true); input.focus(); return;
  }
  const translateOnly = reviewing();
  if (translateOnly && !settings.translationLanguages.includes(language.value)) {
    render.disabled = true;
    try { await refreshSettings(); } finally { render.disabled = false; }
    if (!settings.translationLanguages.includes(language.value)) {
      message(by('help').textContent, true); return;
    }
  }
  const payload = {mode: mode.value, language: language.value, text: input.value, voiceEngine:voiceEngine.value,
    style: new FormData(event.currentTarget).get('look')};
  const visual = visualSource.value;
  payload.visualSource = visual;
  payload.scenePrompt = scenePrompt.value.trim();
  payload.quick = by('quickWan').checked;
  payload.alternateTake = by('alternateTake').checked;
  if (previewToken && !translateOnly) payload.voicePreviewToken = previewToken;
  if (!translateOnly && visual === 'wan') {
    if (!payload.scenePrompt) { message('Describe the moving scene first.', true); scenePrompt.focus(); return; }
    if (!settings.wanReady) {
      render.disabled = true;
      try { await refreshSettings(); } finally { render.disabled = false; }
      if (!settings.wanReady) { message('Wan model installation is still pending. No stock video was used.', true); return; }
    }
  }
  const clip = visual === 'upload' ? clipInput.files[0] : null;
  if (!translateOnly && visual === 'upload' && !clip) { message('Choose an MP4 or WebM clip to use.', true); clipInput.focus(); return; }
  if (!translateOnly && clip && (!/\.(mp4|webm)$/i.test(clip.name) || clip.size > 15 * 1024 * 1024 || !clip.size)) {
    message('Pick a non-empty MP4 or WebM under 15 MB.', true); clipInput.focus(); return;
  }
  clearExport();
  render.disabled = mic.disabled = mode.disabled = language.disabled = input.disabled = clipInput.disabled = visualSource.disabled = scenePrompt.disabled = voiceEngine.disabled = listenVoice.disabled = by('quickWan').disabled = by('alternateTake').disabled = true;
  monitor.setAttribute('aria-busy','true');
  message(translateOnly ? 'Translating locally. The first request may take longer while the model loads…' : visual === 'wan' ? 'Wan is generating new video frames locally. This may take several minutes…' : 'Preparing narration and encoding video…');
  try {
    const options = {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)};
    if (clip && !translateOnly) {
      const form = new FormData();
      const kind = clip.name.toLowerCase().endsWith('.webm') ? 'video/webm' : 'video/mp4';
      form.append('details', JSON.stringify(payload));
      form.append('clip', clip.slice(0, clip.size, kind), kind.endsWith('webm') ? 'video.webm' : 'video.mp4');
      options.body = form;
      delete options.headers;
    }
    const response = await fetch(translateOnly ? '/api/translate' : '/api/render', options);
    const item = await response.json();
    if (!response.ok) throw Error(item.error || 'Render failed.');
    if (translateOnly) {
      clearVoice();
      mode.value = 'script';
      input.value = item.script;
      message(item.language + ' translation ready for review. Edit the text, then render the video.');
      return;
    }
    player.replaceChildren();
    player.poster = item.poster;
    player.src = item.video;
    const track = document.createElement('track');
    track.kind = 'captions'; track.src = item.captions; track.srclang = item.locale;
    track.label = item.language; track.default = true;
    player.append(track);
    player.hidden = false; by('empty').hidden = true;
    by('mp4').href = item.video; by('vtt').href = item.captions;
    by('downloads').hidden = false; by('scriptDetails').hidden = false;
    by('transcript').textContent = item.script;
    const credit = by('credit');
    credit.textContent = item.credit ? item.footage + ' footage: ' + item.credit : 'Footage: your uploaded clip';
    if (item.generatedSceneSeconds) {
      credit.textContent += ' · Check that the scene matches your prompt before sharing.';
    }
    if (item.generatedSceneSeconds && item.seconds > item.generatedSceneSeconds + 0.1) {
      credit.textContent += ' (' + item.generatedSceneSeconds.toFixed(1) + ' sec of generated footage, looped)';
    }
    credit.hidden = false;
    message(item.language + ' · ' + item.seconds + ' sec · MP4 and captions ready.' + (' Narration: ' + item.voiceLabel + (item.usedVoicePreview ? ' (from your preview).' : '.')));
  } catch (error) { message(error.message || 'Rendering is unavailable.', true); }
  finally {
    render.disabled = mic.disabled = mode.disabled = language.disabled = clipInput.disabled = visualSource.disabled = scenePrompt.disabled = voiceEngine.disabled = listenVoice.disabled = by('quickWan').disabled = by('alternateTake').disabled = false;
    sourceUpdated();
    monitor.setAttribute('aria-busy','false');
    if (translateOnly && mode.value === 'script') input.focus();
  }
});

listenVoice.addEventListener('click', async () => {
  if (reviewing()) { message('Preview and verify the translation first, then listen to the narration.',true); return; }
  try {
    clearVoice();
    listenVoice.disabled=render.disabled=mic.disabled=mode.disabled=language.disabled=voiceEngine.disabled=input.disabled=true;
    message('Preparing the selected narration voice…');
    const resp=await fetch('/api/narrate',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({mode:mode.value,language:language.value,style:'rain',text:input.value,voiceEngine:voiceEngine.value})});
    if(!resp.ok){const problem=await resp.json();throw Error(problem.error||'Voice preview failed.');}
    previewToken=resp.headers.get('X-Studio-Voice-Preview');
    const label=resp.headers.get('X-Studio-Voice-Label');
    previewUrl=URL.createObjectURL(await resp.blob());
    voicePreview.src=previewUrl;
    voicePreview.hidden=false;
    message(label + ' ready. Press play to check the exact narration that will go in the export.');
  } catch(e){message(e.message,true);}
  finally {
    listenVoice.disabled=render.disabled=mic.disabled=mode.disabled=language.disabled=voiceEngine.disabled=false;
    sourceUpdated();
  }
});
