/* FGP SIU2D Animations Engine
 * v1.0.0 - SIU Script parser, preview timeline and WebM exporter.
 */
(function () {
  'use strict';

  const CHARACTERS = [
    { id: 'terra', token: 'TERRA', name: 'Terra', color: '#39a96b', expressions: ['normal', 'assustada'] },
    { id: 'jupiter', token: 'JUPITER', name: 'Júpiter', color: '#d79a58', expressions: ['normal'] },
    { id: 'saturno', token: 'SATURNO', name: 'Saturno', color: '#c9a56b', expressions: ['normal'] },
    { id: 'marte', token: 'MARTE', name: 'Marte', color: '#c95d4a', expressions: ['normal'] },
    { id: 'lua', token: 'LUA', name: 'Lua', color: '#d4d8e3', expressions: ['normal', 'braba'] },
    { id: 'sol', token: 'SOL', name: 'Sol', color: '#f1b94d', expressions: ['normal', 'brabo'] },
    { id: 'venus', token: 'VENUS', name: 'Vênus', color: '#d58c55', expressions: ['normal', 'irritada'] },
    { id: 'mercurio', token: 'MERCURIO', name: 'Mercúrio', color: '#a9a29a', expressions: ['normal', 'interessado', 'oculos-escuros'] },
    { id: 'urano', token: 'URANO', name: 'Urano', color: '#70c8d7', expressions: ['normal'] },
    { id: 'plutao', token: 'PLUTAO', name: 'Plutão', color: '#9a7cbd', expressions: ['normal', 'contente'] },
    { id: 'ceres', token: 'CERES', name: 'Ceres', color: '#a9a9a9', expressions: ['normal'] }
  ];

  const EXAMPLE_SCRIPT = [
    '// Expressões permanecem ativas até serem alteradas.',
    'TERRA.EXPRESSAO: "assustada";',
    'TERRA.FALA: "Gente, vocês sabiam que eu tenho 4,54 bilhões de anos?";',
    'TERRA.PAUSA: 1.2;',
    'JUPITER.FALA: "ENTÃO SOMOS IDOSOS!" @2.2;',
    'LUA.EXPRESSAO: "braba";',
    'LUA.FALA: "EU NÃO TENHO CARA DE VELHA!";',
    'LUA.PAUSA: 0.8;',
    'MERCURIO.EXPRESSAO: "oculos-escuros";',
    'MERCURIO.FALA: "Calma, pedra espacial.";'
  ].join('\n');

  const COLORS = {
    backgroundTop: '#111a35',
    backgroundBottom: '#080d1b',
    accent: '#8b7cff'
  };

  const state = {
    events: [],
    totalDuration: 0,
    playing: false,
    exporting: false,
    startTime: 0,
    rafId: 0,
    activeEventId: null,
    currentEvent: null,
    mediaReady: false,
    mediaMissing: true,
    mediaRequestId: 0,
    mediaCandidates: [],
    mediaCandidateIndex: 0,
    recorder: null,
    recorderChunks: [],
    exportCancelled: false,
    canvasContext: null
  };

  const $ = function (id) { return document.getElementById(id); };
  const scriptInput = $('script-input');
  const canvas = $('preview-canvas');
  const ctx = canvas.getContext('2d');
  const sourceVideo = $('source-video');

  const CHARACTER_BY_TOKEN = {};
  CHARACTERS.forEach(function (character) {
    CHARACTER_BY_TOKEN[character.token] = character;
  });

  function normalizeToken(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  }

  function normalizeExpression(value) {
    const token = normalizeToken(value);
    const aliases = {
      NORMAL: 'normal',
      ASSUSTADA: 'assustada',
      ASSUSTADO: 'assustada',
      BRABA: 'braba',
      BRABO: 'brabo',
      INTERESSADO: 'interessado',
      INTERESSADA: 'interessado',
      OCULOS: 'oculos-escuros',
      OCULOSPRETOS: 'oculos-escuros',
      OCULOSDESOL: 'oculos-escuros',
      OCULOSESCUROS: 'oculos-escuros',
      CONTENTE: 'contente',
      IRRITADA: 'irritada'
    };
    return aliases[token] || String(value || '').trim().toLowerCase().replace(/\s+/g, '-');
  }

  function getCharacter(token) {
    const normalized = normalizeToken(token);
    if (normalized === 'JUPITER') return CHARACTER_BY_TOKEN.JUPITER;
    if (normalized === 'VENUS') return CHARACTER_BY_TOKEN.VENUS;
    if (normalized === 'MERCURIO') return CHARACTER_BY_TOKEN.MERCURIO;
    if (normalized === 'PLUTO' || normalized === 'PLUTAO') return CHARACTER_BY_TOKEN.PLUTAO;
    return CHARACTER_BY_TOKEN[normalized] || null;
  }

  function stripComment(line) {
    let quote = '';
    let escaped = false;
    for (let i = 0; i < line.length - 1; i += 1) {
      const char = line[i];
      if (escaped) { escaped = false; continue; }
      if (char === '\\') { escaped = true; continue; }
      if (quote) {
        if (char === quote) quote = '';
        continue;
      }
      if (char === '"' || char === "'") { quote = char; continue; }
      if (char === '/' && line[i + 1] === '/') return line.slice(0, i);
    }
    return line;
  }

  function splitArguments(input) {
    const result = [];
    let current = '';
    let quote = '';
    let escaped = false;
    for (let i = 0; i < input.length; i += 1) {
      const char = input[i];
      if (escaped) { current += char; escaped = false; continue; }
      if (char === '\\') { current += char; escaped = true; continue; }
      if (quote) {
        current += char;
        if (char === quote) quote = '';
        continue;
      }
      if (char === '"' || char === "'") { quote = char; current += char; continue; }
      if (char === ',') {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    if (current.trim() || result.length) result.push(current.trim());
    return result;
  }

  function readString(raw) {
    const value = String(raw || '').trim();
    if (value.length < 2) return null;
    const quote = value[0];
    if ((quote !== '"' && quote !== "'") || value[value.length - 1] !== quote) return null;
    const inner = value.slice(1, -1);
    return inner
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\(["'\\])/g, '$1');
  }

  function parseDuration(raw) {
    if (raw === undefined || raw === null) return null;
    const normalized = String(raw).trim().replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
    const value = Number(normalized);
    if (!Number.isFinite(value) || value <= 0 || value > 600) return null;
    return value;
  }

  function estimateSpeechDuration(text) {
    const words = String(text).trim().match(/\S+/g) || [];
    const punctuation = (String(text).match(/[,.!?;:…]/g) || []).length;
    const estimate = words.length / 2.7 + punctuation * 0.12;
    return Math.max(0.75, Math.min(30, estimate));
  }

  function validateExpression(character, expression, lineNumber, errors) {
    if (character.expressions.indexOf(expression) === -1) {
      errors.push('Linha ' + lineNumber + ': a expressão "' + expression + '" não existe para ' + character.name + '. Disponíveis: ' + character.expressions.join(', ') + '.');
      return false;
    }
    return true;
  }

  function parseScript(source) {
    const events = [];
    const errors = [];
    const expressionState = {};
    CHARACTERS.forEach(function (character) {
      expressionState[character.id] = 'normal';
    });

    const lines = String(source || '').split(/\r?\n/);

    function addEvent(character, type, expression, duration, text, lineNumber) {
      const safeDuration = duration || (type === 'fala' ? estimateSpeechDuration(text) : 1);
      events.push({
        id: events.length,
        characterId: character.id,
        characterName: character.name,
        type: type,
        expression: expression,
        duration: safeDuration,
        text: text || '',
        lineNumber: lineNumber,
        startTime: 0,
        endTime: 0
      });
    }

    lines.forEach(function (originalLine, index) {
      const lineNumber = index + 1;
      let line = stripComment(originalLine).trim();
      if (!line) return;
      line = line.replace(/[;,]\s*$/, '').trim();
      if (!line) return;

      const colonMatch = line.match(/^([A-ZÀ-Ü_]+)\s*\.\s*([A-ZÀ-Ü_]+)\s*:\s*(.*?)\s*$/i);
      const callMatch = line.match(/^([A-ZÀ-Ü_]+)\s*\.\s*([A-ZÀ-Ü_]+)\s*\((.*)\)\s*$/i);
      const commandMatch = colonMatch || callMatch;

      if (!commandMatch) {
        errors.push('Linha ' + lineNumber + ': comando não reconhecido. Exemplo: TERRA.FALA: "Olá!";');
        return;
      }

      const character = getCharacter(commandMatch[1]);
      if (!character) {
        errors.push('Linha ' + lineNumber + ': personagem "' + commandMatch[1] + '" não cadastrado.');
        return;
      }

      const command = normalizeToken(commandMatch[2]);
      const isCall = Boolean(callMatch);
      const rawValue = commandMatch[3].trim();

      if (command === 'EXPRESSAO') {
        let rawExpression = rawValue;
        if (isCall) {
          const args = splitArguments(rawValue);
          rawExpression = args[0] || '';
        }
        const parsedExpression = readString(rawExpression);
        const expression = normalizeExpression(parsedExpression === null ? rawExpression : parsedExpression);
        if (!validateExpression(character, expression, lineNumber, errors)) return;
        expressionState[character.id] = expression;
        return;
      }

      if (command === 'FALA') {
        let text = '';
        let duration = null;
        let expression = expressionState[character.id];

        if (isCall) {
          const args = splitArguments(rawValue);
          const parsedText = readString(args[0]);
          if (parsedText === null) {
            errors.push('Linha ' + lineNumber + ': FALA precisa receber um texto entre aspas.');
            return;
          }
          text = parsedText;
          if (args[1]) {
            const possibleDuration = parseDuration(args[1]);
            if (possibleDuration !== null) {
              duration = possibleDuration;
            } else {
              const inlineExpression = normalizeExpression(readString(args[1]) || args[1]);
              if (!validateExpression(character, inlineExpression, lineNumber, errors)) return;
              expression = inlineExpression;
              expressionState[character.id] = expression;
            }
          }
          if (args[2]) {
            duration = parseDuration(args[2]);
            if (duration === null) {
              errors.push('Linha ' + lineNumber + ': duração inválida. Use um número maior que zero, como 2.5.');
              return;
            }
          }
        } else {
          const match = rawValue.match(/^("(?:\\.|[^"])*"|'(?:\\.|[^'])*')(?:\s*@\s*(\d+(?:[.,]\d+)?))?$/);
          if (!match) {
            errors.push('Linha ' + lineNumber + ': use aspas no texto. Duração manual opcional: TERRA.FALA: "Olá!" @2.5;');
            return;
          }
          text = readString(match[1]);
          if (match[2]) {
            duration = parseDuration(match[2]);
            if (duration === null) {
              errors.push('Linha ' + lineNumber + ': duração inválida.');
              return;
            }
          }
        }

        if (!String(text).trim()) {
          errors.push('Linha ' + lineNumber + ': a fala não pode estar vazia.');
          return;
        }
        addEvent(character, 'fala', expression, duration || estimateSpeechDuration(text), text, lineNumber);
        return;
      }

      if (command === 'PAUSA') {
        let duration = null;
        let expression = expressionState[character.id];

        if (isCall) {
          const args = splitArguments(rawValue);
          if (args.length > 1) {
            const inlineExpression = normalizeExpression(readString(args[0]) || args[0]);
            if (!validateExpression(character, inlineExpression, lineNumber, errors)) return;
            expression = inlineExpression;
            expressionState[character.id] = expression;
            duration = parseDuration(args[1]);
          } else {
            duration = parseDuration(args[0]);
          }
        } else {
          duration = parseDuration(rawValue);
        }

        if (duration === null) {
          errors.push('Linha ' + lineNumber + ': PAUSA precisa de uma duração válida em segundos. Exemplo: TERRA.PAUSA: 1.5;');
          return;
        }
        addEvent(character, 'pausa', expression, duration, '', lineNumber);
        return;
      }

      errors.push('Linha ' + lineNumber + ': comando "' + commandMatch[2] + '" não existe. Use FALA, PAUSA ou EXPRESSAO.');
    });

    let cursor = 0;
    events.forEach(function (event) {
      event.startTime = cursor;
      cursor += event.duration;
      event.endTime = cursor;
    });

    return { events: events, errors: errors, totalDuration: cursor };
  }

  function formatTime(seconds) {
    const safe = Math.max(0, Number(seconds) || 0);
    const minutes = Math.floor(safe / 60);
    const remaining = safe - minutes * 60;
    return String(minutes).padStart(2, '0') + ':' + remaining.toFixed(1).padStart(4, '0');
  }

  function formatLabel(value) {
    return String(value || '')
      .split('-')
      .map(function (part) { return part.charAt(0).toUpperCase() + part.slice(1); })
      .join(' ');
  }

  function setDiagnostics(message, type) {
    const node = $('diagnostics');
    node.className = 'diagnostics ' + (type || 'info');
    node.replaceChildren();
    const icon = document.createElement('span');
    icon.className = 'diagnostic-icon';
    icon.textContent = type === 'error' ? '!' : type === 'success' ? '✓' : 'i';
    const text = document.createElement('span');
    text.textContent = message;
    node.append(icon, text);
  }

  function renderCharacterLibrary() {
    const grid = $('character-grid');
    grid.replaceChildren();
    $('library-count').textContent = CHARACTERS.length + ' personagens cadastrados';
    CHARACTERS.forEach(function (character) {
      const card = document.createElement('article');
      card.className = 'character-card';
      const heading = document.createElement('div');
      heading.className = 'character-card-heading';
      const dot = document.createElement('span');
      dot.className = 'planet-dot';
      dot.style.background = character.color;
      const name = document.createElement('strong');
      name.textContent = character.name;
      heading.append(dot, name);
      const expressions = document.createElement('div');
      expressions.className = 'expression-tags';
      character.expressions.forEach(function (expression) {
        const tag = document.createElement('span');
        tag.className = 'expression-tag';
        tag.textContent = formatLabel(expression);
        expressions.append(tag);
      });
      card.append(heading, expressions);
      grid.append(card);
    });
  }

  function renderTimeline(events, totalDuration) {
    const list = $('timeline-list');
    list.replaceChildren();
    $('timeline-empty').hidden = events.length > 0;
    $('timeline-total').textContent = events.length + (events.length === 1 ? ' segmento' : ' segmentos');

    events.forEach(function (event, index) {
      const item = document.createElement('article');
      item.className = 'timeline-item';
      item.dataset.eventId = String(event.id);

      const marker = document.createElement('span');
      marker.className = 'timeline-marker ' + event.type;
      marker.textContent = String(index + 1).padStart(2, '0');

      const content = document.createElement('div');
      content.className = 'timeline-content';
      const top = document.createElement('div');
      top.className = 'timeline-content-top';
      const title = document.createElement('strong');
      title.textContent = event.characterName + ' · ' + (event.type === 'fala' ? 'Fala' : 'Pausa');
      const timing = document.createElement('span');
      timing.textContent = event.duration.toFixed(2).replace('.', ',') + ' s';
      top.append(title, timing);
      const detail = document.createElement('p');
      detail.textContent = event.type === 'fala' ? event.text : 'Silêncio · expressão ' + formatLabel(event.expression);
      const meta = document.createElement('small');
      meta.textContent = formatLabel(event.expression) + ' · ' + formatTime(event.startTime) + ' → ' + formatTime(event.endTime);
      content.append(top, detail, meta);

      const bar = document.createElement('div');
      bar.className = 'timeline-bar';
      const fill = document.createElement('span');
      fill.style.width = Math.max(2, totalDuration > 0 ? (event.duration / totalDuration) * 100 : 2) + '%';
      fill.className = event.type;
      bar.append(fill);

      item.append(marker, content, bar);
      list.append(item);
    });
  }

  function updateStats(result) {
    $('duration-stat').textContent = formatTime(result.totalDuration);
    $('commands-stat').textContent = String(result.events.length);
    $('current-time').textContent = '00:00.0 / ' + formatTime(result.totalDuration);
    $('timeline-total').textContent = result.events.length + (result.events.length === 1 ? ' segmento' : ' segmentos');
  }

  function clearCurrentMedia() {
    state.mediaRequestId += 1;
    state.mediaReady = false;
    state.mediaMissing = true;
    state.currentEvent = null;
    state.activeEventId = null;
    sourceVideo.pause();
    sourceVideo.removeAttribute('src');
    sourceVideo.load();
    $('asset-notice').classList.remove('assets-loaded');
    $('asset-notice').querySelector('strong').textContent = 'Prévia ilustrativa';
    $('asset-notice').querySelector('p').textContent = 'Selecione um segmento com animação cadastrada para carregar um clipe.';
  }

  function analyzeScript() {
    stopPlayback();
    const result = parseScript(scriptInput.value);
    if (result.errors.length) {
      state.events = [];
      state.totalDuration = 0;
      clearCurrentMedia();
      renderTimeline([], 0);
      $('play-button').disabled = true;
      $('export-button').disabled = true;
      $('stop-button').disabled = true;
      setDiagnostics(result.errors[0] + (result.errors.length > 1 ? ' (+' + (result.errors.length - 1) + ' erro(s))' : ''), 'error');
      updateStats({ events: [], totalDuration: 0 });
      drawFrame(null);
      return false;
    }

    if (!result.events.length) {
      state.events = [];
      state.totalDuration = 0;
      clearCurrentMedia();
      updateStats({ events: [], totalDuration: 0 });
      setDiagnostics('Nenhum comando de animação foi encontrado. Adicione uma fala ou pausa.', 'error');
      $('play-button').disabled = true;
      $('export-button').disabled = true;
      renderTimeline([], 0);
      drawFrame(null);
      return false;
    }

    state.events = result.events;
    state.totalDuration = result.totalDuration;
    renderTimeline(state.events, state.totalDuration);
    updateStats(result);
    $('play-button').disabled = false;
    $('export-button').disabled = false;
    $('stage-placeholder').classList.add('hidden');
    setDiagnostics(result.events.length + ' comando(s) interpretado(s). Duração estimada: ' + formatTime(result.totalDuration) + '.', 'success');
    setActiveEvent(state.events[0]);
    drawFrame(state.events[0]);
    return true;
  }

  function getAssetPath(characterId, expression, type, extension) {
    return 'assets/characters/' + characterId + '/' + expression + '/' + type + '.' + extension;
  }

  function setActiveEvent(event) {
    state.currentEvent = event;
    state.activeEventId = event ? event.id : null;
    if (!event) return;

    $('current-speaker').textContent = event.characterName.toUpperCase() + ' · ' + formatLabel(event.expression).toUpperCase() + ' · ' + event.type.toUpperCase();
    const candidates = [
      getAssetPath(event.characterId, event.expression, event.type, 'mp4'),
      getAssetPath(event.characterId, event.expression, event.type, 'webm')
    ];
    state.mediaCandidates = candidates;
    state.mediaCandidateIndex = 0;
    state.mediaReady = false;
    state.mediaMissing = true;
    state.mediaRequestId += 1;
    const requestId = state.mediaRequestId;

    sourceVideo.pause();
    sourceVideo.onloadeddata = function () {
      if (requestId !== state.mediaRequestId) return;
      state.mediaReady = true;
      state.mediaMissing = false;
      sourceVideo.loop = true;
      sourceVideo.muted = true;
      if (state.playing) sourceVideo.play().catch(function () {});
      $('asset-notice').classList.add('assets-loaded');
      $('asset-notice').querySelector('strong').textContent = 'Animação carregada';
      $('asset-notice').querySelector('p').textContent = 'O clipe de ' + event.characterName + ' (' + formatLabel(event.expression) + ') está em uso.';
      drawFrame(event);
    };
    sourceVideo.onerror = function () {
      if (requestId !== state.mediaRequestId) return;
      state.mediaCandidateIndex += 1;
      if (state.mediaCandidateIndex < state.mediaCandidates.length) {
        sourceVideo.src = state.mediaCandidates[state.mediaCandidateIndex];
        sourceVideo.load();
      } else {
        state.mediaReady = false;
        state.mediaMissing = true;
        $('asset-notice').classList.remove('assets-loaded');
        $('asset-notice').querySelector('strong').textContent = 'Prévia ilustrativa';
        $('asset-notice').querySelector('p').textContent = 'Ainda não encontrei o vídeo desta expressão. O renderizador usará a prévia ilustrativa.';
        drawFrame(event);
      }
    };
    sourceVideo.src = candidates[0];
    sourceVideo.load();
  }

  function drawBackground() {
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, COLORS.backgroundTop);
    gradient.addColorStop(1, COLORS.backgroundBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < 95; i += 1) {
      const x = (i * 137 + 41) % canvas.width;
      const y = (i * 293 + 97) % canvas.height;
      const radius = 2 + (i % 3);
      ctx.globalAlpha = 0.18 + ((i % 5) * 0.08);
      ctx.fillStyle = '#dce7ff';
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawPlaceholderPlanet(event) {
    const character = CHARACTERS.find(function (item) { return item.id === event.characterId; });
    const color = character ? character.color : '#8b7cff';
    const x = canvas.width / 2;
    const y = canvas.height * 0.49;
    const radius = 270;

    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 95;
    const orb = ctx.createRadialGradient(x - 100, y - 120, 20, x, y, radius);
    orb.addColorStop(0, '#ffffff');
    orb.addColorStop(0.16, color);
    orb.addColorStop(1, '#18233e');
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    if (event.characterId === 'saturno') {
      ctx.strokeStyle = 'rgba(230, 205, 160, .8)';
      ctx.lineWidth = 36;
      ctx.beginPath();
      ctx.ellipse(x, y + 35, radius + 115, 95, -0.18, 0, Math.PI * 2);
      ctx.stroke();
    }

    drawFace(event, x, y);
    ctx.restore();
  }

  function drawFace(event, x, y) {
    const expression = event.expression;
    const speaking = event.type === 'fala' && state.playing;
    const eyeY = y - 45;
    const eyeGap = expression === 'assustada' ? 88 : 76;
    const eyeRadius = expression === 'assustada' ? 36 : 28;

    ctx.fillStyle = '#f9fbff';
    [-1, 1].forEach(function (direction) {
      ctx.beginPath();
      ctx.ellipse(x + direction * eyeGap, eyeY, eyeRadius, eyeRadius * 1.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#172033';
      ctx.beginPath();
      ctx.arc(x + direction * eyeGap + 5, eyeY + 3, eyeRadius * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f9fbff';
    });

    if (expression === 'oculos-escuros') {
      ctx.fillStyle = '#121722';
      ctx.fillRect(x - 145, eyeY - 38, 125, 82);
      ctx.fillRect(x + 20, eyeY - 38, 125, 82);
      ctx.fillRect(x - 20, eyeY - 10, 40, 13);
    } else if (expression === 'braba' || expression === 'brabo' || expression === 'irritada') {
      ctx.strokeStyle = '#24202b';
      ctx.lineWidth = 17;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - 145, eyeY - 68);
      ctx.lineTo(x - 48, eyeY - 30);
      ctx.moveTo(x + 145, eyeY - 68);
      ctx.lineTo(x + 48, eyeY - 30);
      ctx.stroke();
    }

    ctx.strokeStyle = '#22202a';
    ctx.lineWidth = 19;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (speaking) {
      ctx.ellipse(x, y + 105, 43, 52, 0, 0, Math.PI * 2);
    } else if (expression === 'assustada') {
      ctx.ellipse(x, y + 112, 39, 55, 0, 0, Math.PI * 2);
    } else if (expression === 'braba' || expression === 'brabo') {
      ctx.moveTo(x - 55, y + 125);
      ctx.lineTo(x + 55, y + 125);
    } else if (expression === 'contente') {
      ctx.arc(x, y + 78, 72, 0.15, Math.PI - 0.15);
    } else {
      ctx.arc(x, y + 75, 64, 0.2, Math.PI - 0.2);
    }
    ctx.stroke();
  }

  function drawCharacterLabel(event) {
    if (!event) return;

    const character = CHARACTERS.find(function (item) { return item.id === event.characterId; });
    const color = character ? character.color : '#9585ff';
    const label = event.characterName;
    const centerX = canvas.width / 2;
    const top = 82;
    const height = 104;

    ctx.save();
    ctx.font = '700 52px Inter, Arial, sans-serif';
    const textWidth = ctx.measureText(label).width;
    const pillWidth = Math.max(250, textWidth + 150);
    const left = (canvas.width - pillWidth) / 2;

    // Fundo escuro translúcido para manter o nome legível sobre qualquer clipe.
    ctx.fillStyle = 'rgba(7, 11, 24, 0.78)';
    ctx.strokeStyle = 'rgba(211, 220, 255, 0.24)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(left, top, pillWidth, height, 30);
    ctx.fill();
    ctx.stroke();

    // Indicador colorido identifica visualmente o personagem.
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(left + 55, top + height / 2, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, centerX + 22, top + height / 2 + 1);
    ctx.restore();
  }

  function drawFrame(event) {
    if (!ctx) return;
    drawBackground();
    if (!event) {
      ctx.fillStyle = 'rgba(230,238,255,.78)';
      ctx.textAlign = 'center';
      ctx.font = '600 42px Arial, sans-serif';
      ctx.fillText('FGP SIU2D ENGINE', canvas.width / 2, canvas.height * 0.5);
      return;
    }

    if (state.mediaReady && sourceVideo.readyState >= 2 && sourceVideo.videoWidth > 0) {
      const sourceRatio = sourceVideo.videoWidth / sourceVideo.videoHeight;
      const shortRatio = 9 / 16;

      if (Math.abs(sourceRatio - shortRatio) < 0.035) {
        // Clipes já produzidos em formato Short ocupam o quadro inteiro.
        ctx.drawImage(sourceVideo, 0, 0, canvas.width, canvas.height);
      } else {
        // Outros formatos são ajustados proporcionalmente, sem distorção.
        const maxWidth = canvas.width * 0.88;
        const maxHeight = canvas.height * 0.62;
        const scale = Math.min(maxWidth / sourceVideo.videoWidth, maxHeight / sourceVideo.videoHeight);
        const width = sourceVideo.videoWidth * scale;
        const height = sourceVideo.videoHeight * scale;
        ctx.drawImage(sourceVideo, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
      }
    } else {
      drawPlaceholderPlanet(event);
    }

    // O nome é desenhado no Canvas, portanto aparece na prévia e no WebM exportado.
    drawCharacterLabel(event);
  }

  function findEventAt(time) {
    for (let i = 0; i < state.events.length; i += 1) {
      if (time >= state.events[i].startTime && time < state.events[i].endTime) return state.events[i];
    }
    return state.events[state.events.length - 1] || null;
  }

  function updatePlaybackUI(elapsed) {
    $('current-time').textContent = formatTime(elapsed) + ' / ' + formatTime(state.totalDuration);

    if (state.exporting) {
      const percentage = state.totalDuration > 0
        ? Math.max(0, Math.min(100, (elapsed / state.totalDuration) * 100))
        : 0;
      const roundedPercentage = Math.floor(percentage);
      const progressBar = $('export-progress-bar');
      const progressPercent = $('export-progress-percent');
      const progressLabel = $('export-progress-label');

      if (progressBar) progressBar.style.width = percentage + '%';
      if (progressPercent) progressPercent.textContent = roundedPercentage + '%';
      if (progressLabel) {
        progressLabel.textContent = 'Renderizando ' + formatTime(elapsed) + ' / ' + formatTime(state.totalDuration);
      }
      const progressTrack = $('export-progress-track');
      if (progressTrack) progressTrack.setAttribute('aria-valuenow', String(roundedPercentage));
    }
  }

  function finishPlayback() {
    state.playing = false;
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = 0;
    sourceVideo.pause();
    $('play-button').disabled = false;
    $('stop-button').disabled = true;
    if (state.recorder && state.recorder.state !== 'inactive') {
      state.recorder.stop();
    }
    updatePlaybackUI(state.totalDuration);
  }

  function playbackFrame(now) {
    if (!state.playing) return;
    const elapsed = Math.min((now - state.startTime) / 1000, state.totalDuration);
    const event = findEventAt(elapsed);
    if (event && event.id !== state.activeEventId) setActiveEvent(event);
    if (event && state.mediaReady && sourceVideo.paused) sourceVideo.play().catch(function () {});
    drawFrame(event);
    updatePlaybackUI(elapsed);

    if (elapsed >= state.totalDuration) {
      finishPlayback();
      return;
    }
    state.rafId = requestAnimationFrame(playbackFrame);
  }

  function playFromStart() {
    if (!state.events.length) return;
    if (state.playing) finishPlayback();
    state.playing = true;
    state.startTime = performance.now();
    state.activeEventId = null;
    $('stage-placeholder').classList.add('hidden');
    $('play-button').disabled = true;
    $('stop-button').disabled = false;
    const first = state.events[0];
    setActiveEvent(first);
    state.rafId = requestAnimationFrame(playbackFrame);
  }

  function stopPlayback() {
    if (state.playing) {
      state.playing = false;
      if (state.rafId) cancelAnimationFrame(state.rafId);
      state.rafId = 0;
      sourceVideo.pause();
      $('play-button').disabled = !state.events.length;
      $('stop-button').disabled = true;
    }

    // Se a exportação for interrompida antes do fim, finalize o MediaRecorder
    // para liberar a captura e permitir uma nova exportação.
    if (state.exporting && state.recorder && state.recorder.state !== 'inactive') {
      state.exportCancelled = true;
      state.recorder.stop();
    }
  }

  function exportWebM() {
    if (!state.events.length) return;
    if (!canvas.captureStream || typeof MediaRecorder === 'undefined') {
      setDiagnostics('Este navegador não oferece a captura de vídeo necessária. Tente uma versão atualizada do Chrome ou Edge.', 'error');
      return;
    }
    if (state.exporting) return;

    // Se a prévia já estiver em reprodução, encerre-a antes de iniciar o recorder.
    // Caso contrário, playFromStart() chamaria finishPlayback() após o recorder.start(),
    // encerrando a exportação recém-iniciada.
    if (state.playing) stopPlayback();

    const supportedTypes = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    const mimeType = supportedTypes.find(function (type) {
      return MediaRecorder.isTypeSupported ? MediaRecorder.isTypeSupported(type) : type === 'video/webm';
    }) || '';
    let stream;
    try {
      stream = canvas.captureStream(30);
      state.recorderChunks = [];
      state.recorder = new MediaRecorder(stream, mimeType ? { mimeType: mimeType, videoBitsPerSecond: 8000000 } : { videoBitsPerSecond: 8000000 });
    } catch (error) {
      if (stream) stream.getTracks().forEach(function (track) { track.stop(); });
      setDiagnostics('Não foi possível iniciar a exportação: ' + error.message, 'error');
      return;
    }

    state.exportCancelled = false;
    state.exporting = true;
    $('export-button').disabled = true;
    $('export-progress').hidden = false;
    $('export-progress').querySelector('small').textContent = 'Renderizando ' + formatTime(state.totalDuration) + ' de animação...';
    $('play-button').disabled = true;

    state.recorder.ondataavailable = function (event) {
      if (event.data && event.data.size > 0) state.recorderChunks.push(event.data);
    };

    state.recorder.onerror = function (event) {
      setDiagnostics('Falha durante a gravação: ' + (event.error ? event.error.message : 'erro desconhecido') + '.', 'error');
    };

    state.recorder.onstop = function () {
      const blob = new Blob(state.recorderChunks, { type: mimeType || 'video/webm' });
      stream.getTracks().forEach(function (track) { track.stop(); });
      state.exporting = false;
      $('export-button').disabled = false;
      $('export-progress').hidden = true;

      const wasCancelled = state.exportCancelled;
      state.exportCancelled = false;
      if (wasCancelled) {
        state.recorderChunks = [];
        setDiagnostics('Exportação interrompida. Nenhum arquivo parcial foi baixado.', 'info');
        return;
      }

      if (!blob.size) {
        setDiagnostics('O arquivo exportado ficou vazio. Tente reproduzir a prévia e exportar novamente.', 'error');
        return;
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      link.href = url;
      link.download = 'FGP-SIU2D-' + stamp + '.webm';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      setDiagnostics('Exportação concluída! O vídeo WebM foi gerado sem dublagem.', 'success');
    };

    state.recorder.start(250);
    playFromStart();
  }

  function bindEvents() {
    $('analyze-button').addEventListener('click', analyzeScript);
    $('load-example').addEventListener('click', function () {
      scriptInput.value = EXAMPLE_SCRIPT;
      try { localStorage.setItem('fgp-siu2d-script', EXAMPLE_SCRIPT); } catch (error) {}
      analyzeScript();
    });
    $('play-button').addEventListener('click', playFromStart);
    $('stop-button').addEventListener('click', stopPlayback);
    $('export-button').addEventListener('click', exportWebM);

    scriptInput.addEventListener('input', function () {
      try { localStorage.setItem('fgp-siu2d-script', scriptInput.value); } catch (error) {}
    });

    $('timeline-list').addEventListener('click', function (event) {
      const item = event.target.closest('.timeline-item');
      if (!item) return;
      const target = state.events.find(function (entry) { return entry.id === Number(item.dataset.eventId); });
      if (!target) return;
      stopPlayback();
      setActiveEvent(target);
      drawFrame(target);
      $('current-time').textContent = formatTime(target.startTime) + ' / ' + formatTime(state.totalDuration);
    });
  }

  function initialize() {
    renderCharacterLibrary();
    bindEvents();
    let savedScript = '';
    try { savedScript = localStorage.getItem('fgp-siu2d-script') || ''; } catch (error) {}
    scriptInput.value = savedScript || EXAMPLE_SCRIPT;
    drawFrame(null);
    analyzeScript();
  }

  initialize();
})();