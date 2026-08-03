// Bundle client-side del widget de chat con chips de consulta ciudadana.
// Se sirve tal cual, precedido por un snippet que setea window.__RIGBOT_CONFIG
// (ver src/index.js widgetHandler). Misma arquitectura de widget/embed-core,
// extendida con config.buttons: [{label, query}] renderizados como chips
// sobre el input — al clickear, disparan la misma query que si el usuario
// la hubiera tipeado. Los chips se colapsan tras la primera interacción
// (patrón consulta ciudadana: preguntas frecuentes primero, chat libre después).
(() => {
  const config = window.__RIGBOT_CONFIG || {};
  const apiUrl = config.apiUrl;

  if (!apiUrl) {
    console.error('[widget] falta apiUrl en window.__RIGBOT_CONFIG. El widget no puede funcionar.');
    return;
  }

  const clientId = config.clientId || 'demo-client';
  const primaryColor = config.primaryColor || '#0f172a';
  const brandName = config.brandName || 'Asistente Virtual';
  const welcomeMessage = config.welcomeMessage || 'Hola 👋 ¿En qué puedo ayudarte hoy?';
  const whatsappNumber = (config.whatsappNumber || '').replace(/\D/g, '');
  const buttons = Array.isArray(config.buttons) ? config.buttons : [];

  let chatBubbleElement = null;
  let whatsappBubbleElement = null;
  let chatWindowElement = null;
  let whatsappModalElement = null;
  let conversationHistory = [];
  let sessionState = null;
  let sessionId = null;
  let buttonsCollapsed = false;

  const initWidget = () => {
    createBubbles();

    chatBubbleElement = document.getElementById('bf-widget-bubble-chat');
    if (chatBubbleElement && !chatBubbleElement.dataset.listenerAttached) {
      chatBubbleElement.addEventListener('click', toggleChatWindow);
      chatBubbleElement.dataset.listenerAttached = 'true';
    }

    whatsappBubbleElement = document.getElementById('bf-widget-bubble-whatsapp');
    if (whatsappBubbleElement && !whatsappBubbleElement.dataset.listenerAttached) {
      whatsappBubbleElement.addEventListener('click', handleWhatsAppBubbleClick);
      whatsappBubbleElement.dataset.listenerAttached = 'true';
    }
  };

  const createBubbles = () => {
    if (!document.getElementById('bf-widget-bubble-chat')) {
      chatBubbleElement = document.createElement('div');
      chatBubbleElement.id = 'bf-widget-bubble-chat';
      chatBubbleElement.setAttribute('aria-label', `Abrir chat con ${brandName}`);
      chatBubbleElement.title = `Chatear con ${brandName}`;
      chatBubbleElement.style.cssText = `
        position: fixed; bottom: 20px; right: 90px; width: 60px; height: 60px;
        background-color: ${primaryColor}; color: white; border-radius: 50%;
        box-shadow: 0 4px 12px rgba(0,0,0,0.25); display: flex; align-items: center;
        justify-content: center; cursor: pointer; z-index: 9998;
        transition: transform 0.2s ease-in-out, box-shadow 0.2s ease-in-out;
      `;
      chatBubbleElement.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>`;
      chatBubbleElement.onmouseenter = () => { if (chatBubbleElement) { chatBubbleElement.style.transform = 'scale(1.1)'; chatBubbleElement.style.boxShadow = '0 6px 16px rgba(0,0,0,0.3)'; } };
      chatBubbleElement.onmouseleave = () => { if (chatBubbleElement) { chatBubbleElement.style.transform = 'scale(1)'; chatBubbleElement.style.boxShadow = '0 4px 12px rgba(0,0,0,0.25)'; } };
      document.body.appendChild(chatBubbleElement);
    }

    const hasWhatsapp = whatsappNumber.length > 5;
    if (hasWhatsapp) {
      if (!document.getElementById('bf-widget-bubble-whatsapp')) {
        whatsappBubbleElement = document.createElement('div');
        whatsappBubbleElement.id = 'bf-widget-bubble-whatsapp';
        whatsappBubbleElement.setAttribute('aria-label', 'Contactar por WhatsApp');
        whatsappBubbleElement.title = 'Contactar por WhatsApp';
        whatsappBubbleElement.style.cssText = `
          position: fixed; bottom: 20px; right: 20px; width: 60px; height: 60px;
          background-color: #25D366; color: white; border-radius: 50%;
          box-shadow: 0 4px 12px rgba(0,0,0,0.25); display: flex; align-items: center;
          justify-content: center; cursor: pointer; z-index: 9998; text-decoration: none;
          transition: transform 0.2s ease-in-out, box-shadow 0.2s ease-in-out;
        `;
        whatsappBubbleElement.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 24 24" fill="currentColor"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.712-1.001z"/></svg>`;
        whatsappBubbleElement.onmouseenter = () => { if (whatsappBubbleElement) whatsappBubbleElement.style.transform = 'scale(1.1)'; };
        whatsappBubbleElement.onmouseleave = () => { if (whatsappBubbleElement) whatsappBubbleElement.style.transform = 'scale(1)'; };
        document.body.appendChild(whatsappBubbleElement);
      }
    } else {
      const existingBubble = document.getElementById('bf-widget-bubble-whatsapp');
      if (existingBubble) existingBubble.remove();
    }
  };

  const handleWhatsAppBubbleClick = () => {
    if (document.getElementById('bf-widget-whatsapp-modal')) return;
    openWhatsAppModal();
  };

  const openWhatsAppModal = () => {
    whatsappModalElement = document.createElement('div');
    whatsappModalElement.id = 'bf-widget-whatsapp-modal';
    whatsappModalElement.style.cssText = `position: fixed; bottom: 90px; right: 20px; width: 320px; max-width: 90vw; background-color: #ffffff; border-radius: 12px; box-shadow: 0 8px 24px rgba(0,0,0,0.2); display: flex; flex-direction: column; z-index: 10001; overflow: hidden; border: 1px solid #e0e0e0; font-family: 'Roboto', 'Segoe UI', Arial, sans-serif; opacity: 0; transform: translateY(20px) scale(0.95); transition: opacity 0.3s ease-out, transform 0.3s ease-out;`;
    requestAnimationFrame(() => { if (whatsappModalElement) { whatsappModalElement.style.opacity = '1'; whatsappModalElement.style.transform = 'translateY(0) scale(1)'; } });
    whatsappModalElement.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; background-color: #25D366; color: white; border-top-left-radius: 11px; border-top-right-radius: 11px;">
        <span style="font-weight: bold; font-size: 16px;">Iniciar Chat en WhatsApp</span>
        <button id="bf-widget-whatsapp-modal-close" aria-label="Cerrar" style="background: none; border: none; color: white; font-size: 24px; cursor: pointer; line-height: 1;">&times;</button>
      </div>
      <div style="padding: 16px; display: flex; flex-direction: column; gap: 12px;">
        <p style="font-size: 13px; color: #555; text-align: center; margin-bottom: 5px;">Déjanos tus datos (opcional) o chatea directamente.</p>
        <div>
          <label for="bf-widget-wa-name" style="display: block; font-size: 13px; color: #333; margin-bottom: 4px;">Nombre (opcional):</label>
          <input type="text" id="bf-widget-wa-name" placeholder="Tu nombre" style="box-sizing: border-box; width: 100%; border: 1px solid #ccc; border-radius: 6px; padding: 10px; font-size: 14px; outline-color: #25D366;" />
        </div>
        <div>
          <label for="bf-widget-wa-phone" style="display: block; font-size: 13px; color: #333; margin-bottom: 4px;">Tu Teléfono (opcional, con código país):</label>
          <input type="tel" id="bf-widget-wa-phone" placeholder="+56 9 1234 5678" style="box-sizing: border-box; width: 100%; border: 1px solid #ccc; border-radius: 6px; padding: 10px; font-size: 14px; outline-color: #25D366;" />
        </div>
        <button id="bf-widget-wa-send" style="background-color: #128C7E; color: white; border: none; border-radius: 8px; padding: 12px; font-size: 15px; font-weight: bold; cursor: pointer; transition: background-color 0.2s;">Chatear en WhatsApp</button>
        <button id="bf-widget-wa-skip" style="background:none; border:none; color:${primaryColor}; font-size:13px; text-decoration:underline; cursor:pointer; margin-top:4px; padding: 5px;">O chatear directamente sin dejar datos</button>
      </div>
    `;
    document.body.appendChild(whatsappModalElement);
    document.getElementById('bf-widget-whatsapp-modal-close').addEventListener('click', closeWhatsAppModal);
    document.getElementById('bf-widget-wa-send').addEventListener('click', () => submitWhatsAppForm(false));
    document.getElementById('bf-widget-wa-skip').addEventListener('click', () => submitWhatsAppForm(true));
    const phoneInputElement = document.getElementById('bf-widget-wa-phone');
    if (phoneInputElement) {
      phoneInputElement.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); submitWhatsAppForm(false); }
      });
    }
    document.getElementById('bf-widget-wa-name').focus();
  };

  const closeWhatsAppModal = () => {
    if (whatsappModalElement) {
      whatsappModalElement.style.opacity = '0';
      whatsappModalElement.style.transform = 'translateY(20px) scale(0.95)';
      setTimeout(() => {
        if (whatsappModalElement && document.body.contains(whatsappModalElement)) {
          whatsappModalElement.remove();
        }
        whatsappModalElement = null;
      }, 300);
    }
  };

  const submitWhatsAppForm = (skipDataCollection = false) => {
    const nameInput = document.getElementById('bf-widget-wa-name');
    const phoneInput = document.getElementById('bf-widget-wa-phone');
    let userName = 'Interesado/a';
    let userPhone = '';
    if (!skipDataCollection) {
      if (nameInput && nameInput.value.trim() !== '') userName = nameInput.value.trim();
      if (phoneInput && phoneInput.value.trim() !== '') {
        userPhone = phoneInput.value.trim();
        if (userPhone.length > 0 && userPhone.length < 7) {
          alert("Por favor, ingresa un número de teléfono más completo o presiona 'Omitir'.");
          if (phoneInput) phoneInput.focus();
          return;
        }
      }
    }
    if (!whatsappNumber) { console.error('[widget] no hay número de WhatsApp válido para iniciar el chat.'); return; }
    let defaultMessage = 'Hola, quisiera más información.';
    if (userName !== 'Interesado/a' && userPhone) { defaultMessage = `Hola, soy ${userName} (mi teléfono es ${userPhone}). Quisiera más información.`;
    } else if (userName !== 'Interesado/a') { defaultMessage = `Hola, soy ${userName}. Quisiera más información.`; }
    const whatsappLink = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(defaultMessage)}`;
    window.open(whatsappLink, '_blank');
    closeWhatsAppModal();
  };

  const toggleChatWindow = () => {
    if (chatWindowElement && document.body.contains(chatWindowElement)) {
      closeChatWindow();
    } else {
      openChatWindow();
    }
  };

  const openChatWindow = () => {
    if (document.getElementById('bf-widget-window')) return;
    conversationHistory = [];
    sessionState = null;
    buttonsCollapsed = false;
    chatWindowElement = document.createElement('div');
    chatWindowElement.id = 'bf-widget-window';
    chatWindowElement.style.cssText = `position: fixed; bottom: 90px; right: 20px; width: 350px; max-width: 90vw; height: 500px; max-height: 70vh; background-color: #ffffff; border-radius: 12px; box-shadow: 0 8px 24px rgba(0,0,0,0.2); display: flex; flex-direction: column; z-index: 10000; overflow: hidden; border: 1px solid #e0e0e0; font-family: 'Roboto', 'Segoe UI', Arial, sans-serif; opacity: 0; transform: translateY(20px); transition: opacity 0.3s ease-out, transform 0.3s ease-out;`;
    requestAnimationFrame(() => { if (chatWindowElement) { chatWindowElement.style.opacity = '1'; chatWindowElement.style.transform = 'translateY(0)'; } });
    chatWindowElement.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; background-color: ${primaryColor}; color: white; border-top-left-radius: 11px; border-top-right-radius: 11px;">
        <span style="font-weight: bold; font-size: 16px;">${brandName}</span>
        <button id="bf-widget-close" aria-label="Cerrar chat" style="background: none; border: none; color: white; font-size: 24px; cursor: pointer; line-height: 1;">&times;</button>
      </div>
      <div id="bf-widget-messages" style="flex: 1; padding: 12px; overflow-y: auto; background-color: #f7f9fc; display: flex; flex-direction: column; gap: 8px;"></div>
      <div id="bf-widget-buttons-row" style="display: none; flex-wrap: wrap; gap: 6px; padding: 0 12px 8px; background-color: #f7f9fc;"></div>
      <div style="display: flex; border-top: 1px solid #e0e0e0; padding: 8px; background-color: #f0f0f0;">
        <input type="text" id="bf-widget-input" placeholder="Escribe tu mensaje..." style="flex: 1; border: 1px solid #ccc; border-radius: 20px; padding: 10px 15px; font-size: 14px; outline: none; margin-right: 8px;" />
        <button id="bf-widget-send" aria-label="Enviar mensaje" style="background-color: ${primaryColor}; color: white; border: none; border-radius: 50%; width: 40px; height: 40px; font-size: 18px; cursor: pointer; display: flex; align-items: center; justify-content: center;">
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
        </button>
      </div>
    `;
    document.body.appendChild(chatWindowElement);
    document.getElementById('bf-widget-close').addEventListener('click', closeChatWindow);
    document.getElementById('bf-widget-send').addEventListener('click', () => sendMessage());
    document.getElementById('bf-widget-input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } });
    addMessageToChat(welcomeMessage, 'bot');
    conversationHistory.push({ role: 'assistant', content: welcomeMessage });
    renderButtonsRow();
    const inputField = document.getElementById('bf-widget-input');
    if (inputField && typeof inputField.focus === 'function') inputField.focus();
  };

  const closeChatWindow = () => {
    if (chatWindowElement) {
      chatWindowElement.style.opacity = '0';
      chatWindowElement.style.transform = 'translateY(20px)';
      setTimeout(() => { if (chatWindowElement && document.body.contains(chatWindowElement)) { chatWindowElement.remove(); } chatWindowElement = null; }, 300);
    }
  };

  // Chips de consulta ciudadana: se muestran arriba del input mientras no
  // haya habido interacción. sendMessage() los colapsa tras el primer envío
  // (manual o por chip) — patrón "preguntas frecuentes primero, chat libre después".
  const renderButtonsRow = () => {
    const buttonsRow = document.getElementById('bf-widget-buttons-row');
    if (!buttonsRow) return;
    if (buttonsCollapsed || buttons.length === 0) {
      buttonsRow.style.display = 'none';
      buttonsRow.innerHTML = '';
      return;
    }
    buttonsRow.innerHTML = '';
    buttonsRow.style.display = 'flex';
    buttons.forEach((item) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.textContent = item.label;
      chip.style.cssText = `background: #ffffff; color: ${primaryColor}; border: 1px solid ${primaryColor}; border-radius: 16px; padding: 6px 12px; font-size: 13px; cursor: pointer; white-space: nowrap;`;
      chip.addEventListener('click', () => sendMessage(item.query));
      buttonsRow.appendChild(chip);
    });
  };

  const addMessageToChat = (text, sender = 'bot', isLoading = false) => {
    const chatMessagesContainer = document.getElementById('bf-widget-messages');
    if (!chatMessagesContainer) return;
    const existingTypingIndicator = document.getElementById('bf-widget-typing');
    if (existingTypingIndicator) existingTypingIndicator.remove();
    const messageBubble = document.createElement('div');
    messageBubble.style.cssText = `padding: 10px 14px; border-radius: 18px; margin-bottom: 4px; max-width: 75%; word-wrap: break-word; line-height: 1.4; font-size: 14px; box-shadow: 0 1px 2px rgba(0,0,0,0.1);`;
    if (sender === 'user') {
      messageBubble.style.backgroundColor = primaryColor; messageBubble.style.color = 'white';
      messageBubble.style.marginLeft = 'auto'; messageBubble.style.borderBottomRightRadius = '4px';
    } else {
      messageBubble.style.backgroundColor = '#e9ecef'; messageBubble.style.color = '#333';
      messageBubble.style.marginRight = 'auto'; messageBubble.style.borderBottomLeftRadius = '4px';
    }
    if (isLoading) {
      messageBubble.id = 'bf-widget-typing';
      messageBubble.innerHTML = `<div style="display: flex; align-items: center; justify-content: center; height: 20px;"><div style="width: 6px; height: 6px; margin: 0 2px; background-color: #888; border-radius: 50%; animation: bfWidgetDotFlashing 1s infinite linear alternate;"></div><div style="width: 6px; height: 6px; margin: 0 2px; background-color: #888; border-radius: 50%; animation: bfWidgetDotFlashing 1s infinite linear alternate; animation-delay: 0.2s;"></div><div style="width: 6px; height: 6px; margin: 0 2px; background-color: #888; border-radius: 50%; animation: bfWidgetDotFlashing 1s infinite linear alternate; animation-delay: 0.4s;"></div></div>`;
      if (!document.getElementById('bf-widget-animation-styles')) {
        const styleSheet = document.createElement('style'); styleSheet.id = 'bf-widget-animation-styles';
        styleSheet.innerText = `@keyframes bfWidgetDotFlashing { 0% { background-color: #888; } 50%, 100% { background-color: #ccc; } }`;
        document.head.appendChild(styleSheet);
      }
    } else {
      messageBubble.textContent = text;
    }
    chatMessagesContainer.appendChild(messageBubble);
    if (chatMessagesContainer.scrollTo) {
      chatMessagesContainer.scrollTo({ top: chatMessagesContainer.scrollHeight, behavior: 'smooth' });
    } else {
      chatMessagesContainer.scrollTop = chatMessagesContainer.scrollHeight;
    }
  };

  // queryOverride viene de un chip clickeado; si falta, se lee el input como
  // si el usuario hubiera tipeado y presionado enviar.
  const sendMessage = async (queryOverride) => {
    const inputElement = document.getElementById('bf-widget-input');
    let text;
    if (typeof queryOverride === 'string') {
      text = queryOverride.trim();
    } else {
      if (!inputElement || typeof inputElement.value === 'undefined') return;
      text = inputElement.value.trim();
    }
    if (!text) return;

    if (!buttonsCollapsed) {
      buttonsCollapsed = true;
      renderButtonsRow();
    }

    addMessageToChat(text, 'user');
    if (inputElement && typeof queryOverride !== 'string') {
      inputElement.value = '';
      if (typeof inputElement.focus === 'function') inputElement.focus();
    }
    addMessageToChat('', 'bot', true);
    conversationHistory.push({ role: 'user', content: text });

    if (!sessionId) sessionId = `widget_session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    const payload = {
      message: text,
      clientId,
      sessionId,
      conversationHistory,
      sessionState,
    };

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const existingTypingIndicator = document.getElementById('bf-widget-typing');
      if (existingTypingIndicator) existingTypingIndicator.remove();
      if (!response.ok) {
        let errorData; try { errorData = await response.json(); } catch (e) { /* respuesta sin JSON */ }
        const botErrorMessage = (errorData && errorData.error) || 'Hubo un problema con la respuesta del servidor.';
        addMessageToChat(botErrorMessage, 'bot');
        conversationHistory.push({ role: 'assistant', content: botErrorMessage });
        sessionState = (errorData && errorData.sessionState) || sessionState;
        return;
      }
      const data = await response.json();
      const botResponseText = data.response || data.reply || 'Lo siento, no he podido procesar eso en este momento.';
      sessionState = data.sessionState || sessionState;
      addMessageToChat(botResponseText, 'bot');
      conversationHistory.push({ role: 'assistant', content: botResponseText });
    } catch (err) {
      const existingTypingIndicator = document.getElementById('bf-widget-typing');
      if (existingTypingIndicator) existingTypingIndicator.remove();
      const networkErrorMsg = 'Ups, parece que hay un problema de conexión. Intenta de nuevo.';
      addMessageToChat(networkErrorMsg, 'bot');
      conversationHistory.push({ role: 'assistant', content: networkErrorMsg });
    }
  };

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    initWidget();
  } else {
    window.addEventListener('DOMContentLoaded', initWidget);
  }
})();
