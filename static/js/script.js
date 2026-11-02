(function() {
  // ----- DOM refs -----
  const messagesContainer = document.getElementById('messagesContainer');
  const emptyState = document.getElementById('emptyState');
  const chatInput = document.getElementById('chatInput');
  const sendBtn = document.getElementById('sendBtn');
  const newChatBtn = document.getElementById('newChatBtn');
  const convoList = document.getElementById('convoList');
  const searchInput = document.getElementById('searchInput');
  const toast = document.getElementById('toast');
  const chatTitle = document.getElementById('chatTitle');
  const settingsModal = document.getElementById('settingsModal');
  const closeModalBtn = document.getElementById('closeModalBtn');

  // ----- State -----
  let currentChatId = null;
  let isWaitingForAI = false;
  let toastTimeout = null;
  let conversations = [];
  let currentMessages = [];
  let chatCounter = 0;
  let isNewChat = true;

  // ----- Helpers -----
  function generateTitle(text) {
    const t = text.trim();
    if (/order|delivery|package|shipping|track/i.test(t)) return 'Order Status';
    if (/refund|return|money back/i.test(t)) return 'Refund Request';
    if (/payment|pay|card|charge/i.test(t)) return 'Payment Issue';
    if (/technical|bug|error|crash|login/i.test(t)) return 'Technical Support';
    if (/product|item|feature|spec/i.test(t)) return 'Product Inquiry';
    if (/delay|late|wait/i.test(t)) return 'Delivery Delay';
    return t.slice(0, 40) + (t.length>40?'...':'');
  }

  function getTimeGroup(date) {
    const now = new Date();
    const d = new Date(date);
    const diff = (now - d) / (1000*60*60*24);
    if (diff < 1) return 'Today';
    if (diff < 2) return 'Yesterday';
    if (diff < 7) return 'This Week';
    return 'Earlier';
  }

  function formatTime(date) {
    const d = new Date(date);
    return d.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
  }

  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toast.classList.remove('show'), 2000);
  }

  function autoGrow() {
    chatInput.style.height = 'auto';
    chatInput.style.height = Math.min(chatInput.scrollHeight, 150) + 'px';
  }
  chatInput.addEventListener('input', autoGrow);

  // ----- Render conversations -----
  function renderConversations(filter='') {
    const grouped = {};
    const filtered = conversations.filter(c => 
      c.title.toLowerCase().includes(filter.toLowerCase()) ||
      c.messages.some(m => m.text.toLowerCase().includes(filter.toLowerCase()))
    );
    filtered.forEach(c => {
      const g = getTimeGroup(c.updatedAt);
      if (!grouped[g]) grouped[g] = [];
      grouped[g].push(c);
    });
    const order = ['Today','Yesterday','This Week','Earlier'];
    let html = '';
    if (filtered.length === 0) {
      html = `<div class="empty-convo"><i class="fas fa-comment"></i><div class="empty-title">No conversations yet</div><div class="empty-sub">Start your first conversation.</div></div>`;
    } else {
      order.forEach(g => {
        if (grouped[g]) {
          html += `<div class="convo-group-label">${g}</div>`;
          grouped[g].forEach(c => {
            const last = c.messages[c.messages.length-1];
            const preview = last ? last.text.slice(0,40)+(last.text.length>40?'...':'') : 'No messages';
            const active = c.id === currentChatId ? 'active' : '';
            html += `
              <div class="convo-item ${active}" data-id="${c.id}">
                <div class="convo-header"><i class="fas fa-circle" style="font-size:8px;color:#7C3AED;"></i><span class="convo-text">${c.title}</span></div>
                <div class="convo-meta"><span class="preview">${preview}</span><span>${formatTime(c.updatedAt)}</span></div>
                <div class="convo-menu" data-id="${c.id}"><i class="fas fa-ellipsis-v"></i></div>
              </div>
            `;
          });
        }
      });
    }
    convoList.innerHTML = html;
    // Attach click events
    convoList.querySelectorAll('.convo-item').forEach(el => {
      el.addEventListener('click', function(e) {
        if (e.target.closest('.convo-menu')) return;
        const id = parseInt(this.dataset.id);
        loadConversation(id);
      });
    });
    // Menu click
    convoList.querySelectorAll('.convo-menu').forEach(menu => {
      menu.addEventListener('click', function(e) {
        e.stopPropagation();
        const id = parseInt(this.dataset.id);
        showConversationMenu(id);
      });
    });
  }

  // ----- Load conversation -----
  function loadConversation(id) {
    const convo = conversations.find(c => c.id === id);
    if (!convo) return;
    currentChatId = id;
    currentMessages = convo.messages.slice();
    isNewChat = false;
    chatTitle.textContent = convo.title;
    // Clear messages
    while (messagesContainer.firstChild) messagesContainer.removeChild(messagesContainer.firstChild);
    if (currentMessages.length === 0) {
      emptyState.style.display = 'block';
    } else {
      emptyState.style.display = 'none';
      currentMessages.forEach(msg => {
        const bubble = createBubble(msg.text, msg.sender, msg.timestamp);
        messagesContainer.appendChild(bubble);
      });
    }
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
    renderConversations(searchInput.value);
    showToast('Conversation loaded');
  }

  // ----- Create bubble DOM -----
  function createBubble(text, sender, timestamp) {
    const now = timestamp ? new Date(timestamp) : new Date();
    const timeStr = formatTime(now);
    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${sender}`;
    const actions = sender === 'ai' ? `
      <div class="message-actions">
        <button class="copy-btn"><i class="fas fa-copy"></i></button>
        <button class="like-btn"><i class="fas fa-thumbs-up"></i></button>
        <button class="dislike-btn"><i class="fas fa-thumbs-down"></i></button>
        <button class="regenerate-btn"><i class="fas fa-redo-alt"></i></button>
      </div>
    ` : '';
    bubble.innerHTML = `
      <div class="bubble-avatar">${sender === 'user' ? 'GU' : 'AI'}</div>
      <div class="bubble-content">
        <div class="bubble message-content"></div>
        <div class="bubble-time">${timeStr}</div>
        ${actions}
      </div>
    `;
const content = bubble.querySelector(".message-content");

if (sender === "ai") {
    content.innerHTML = text;
} else {
    content.textContent = text;
}

    // Attach action events
    bubble.querySelectorAll('.copy-btn').forEach(b => b.addEventListener('click', (e) => {
      navigator.clipboard?.writeText(text).then(() => showToast('Copied!'));
    }));
    bubble.querySelectorAll('.like-btn').forEach(b => b.addEventListener('click', () => showToast('Liked!')));
    bubble.querySelectorAll('.dislike-btn').forEach(b => b.addEventListener('click', () => showToast('Disliked!')));
    bubble.querySelectorAll('.regenerate-btn').forEach(b => b.addEventListener('click', () => {
      showToast('Regenerate (dummy)');
    }));
    return bubble;
  }

  // ----- Add message -----
  function addMessage(text, sender) {
    if (emptyState) emptyState.style.display = 'none';
    const bubble = createBubble(text, sender);
    messagesContainer.appendChild(bubble);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
    // Save to current conversation
    const timestamp = new Date().toISOString();
    currentMessages.push({ text, sender, timestamp });
    // Update conversation
    if (currentChatId !== null) {
      const convo = conversations.find(c => c.id === currentChatId);
      if (convo) {
        convo.messages = currentMessages.slice();
        convo.updatedAt = timestamp;
        if (convo.messages.length === 1 && sender === 'user') {
          convo.title = generateTitle(text);
          chatTitle.textContent = convo.title;
        }
        renderConversations(searchInput.value);
      }
    }
  }

  // ----- Typing indicator -----
  function showTyping() {
    const typing = document.createElement('div');
    typing.className = 'typing-indicator';
    typing.id = 'typingIndicator';
    typing.innerHTML = `<div class="typing-dots"><span></span><span></span><span></span></div><span class="typing-text">AI is thinking...</span>`;
    messagesContainer.appendChild(typing);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }
  function removeTyping() {
    const el = document.getElementById('typingIndicator');
    if (el) el.remove();
  }

  // ----- Send message (backend call) -----
  async function handleSendMessage() {
    const text = chatInput.value.trim();
    if (!text || isWaitingForAI) return;

    // If no current conversation, create one
    if (currentChatId === null) {
      const id = ++chatCounter;
      const title = generateTitle(text);
      const convo = { id, title, messages: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      conversations.unshift(convo);
      currentChatId = id;
      currentMessages = [];
      isNewChat = false;
      chatTitle.textContent = title;
      renderConversations(searchInput.value);
    }

    addMessage(text, 'user');
    chatInput.value = '';
    autoGrow();
    showToast('Message sent');
    isWaitingForAI = true;
    showTyping();

    try {
      const response = await fetch('/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: text })
});

const data = await response.json();

removeTyping();

const aiMessage = `
<div class="ai-response">

    <div class="response-section">
        <div class="section-title">🤖 AI Response</div>
        <div class="section-body">
            ${data.reply}
        </div>
    </div>

    <div class="response-section">
        <div class="section-title">📋 Ticket Summary</div>
        <div class="section-body">
            ${data.ticket_summary.replace(/\n/g,"<br>")}
        </div>
    </div>

    <div class="analysis-row">

        <div class="analysis-card">
            <div class="analysis-title">🎯 Intent</div>
            <div class="analysis-value">${data.intent}</div>
            <div class="analysis-confidence">
                Confidence: ${data.confidence}%
            </div>
        </div>

        <div class="analysis-card">
            <div class="analysis-title">😊 Sentiment</div>
            <div class="analysis-value">${data.sentiment}</div>
            <div class="analysis-confidence">
                Confidence: ${data.sentiment_confidence}%
            </div>
        </div>

    </div>

</div>
`;

addMessage(aiMessage,"ai");
      

    } catch (error) {
      removeTyping();
      addMessage('Error connecting to Flask.', 'ai');
      console.error(error);
    }
    isWaitingForAI = false;
  }

  // ----- New chat -----
  function newChat() {
    // Save current if any
    if (currentChatId !== null) {
      const convo = conversations.find(c => c.id === currentChatId);
      if (convo) {
        convo.messages = currentMessages.slice();
        convo.updatedAt = new Date().toISOString();
      }
    }
    currentChatId = null;
    currentMessages = [];
    isNewChat = true;
    chatTitle.textContent = 'AI Support';
    while (messagesContainer.firstChild) messagesContainer.removeChild(messagesContainer.firstChild);
    emptyState.style.display = 'block';
    renderConversations(searchInput.value);
    showToast('New chat started');
  }

  // ----- Conversation menu (rename, delete) -----
  function showConversationMenu(id) {
    const convo = conversations.find(c => c.id === id);
    if (!convo) return;
    // Show a custom prompt with rename and delete
    const choice = confirm(`Options for "${convo.title}"\n\nOK = Rename\nCancel = Delete`);
    if (choice) {
      // Rename
      const newTitle = prompt('Rename conversation:', convo.title);
      if (newTitle && newTitle.trim()) {
        convo.title = newTitle.trim();
        if (currentChatId === id) chatTitle.textContent = convo.title;
        renderConversations(searchInput.value);
        showToast('Renamed');
      }
    } else {
      // Delete - second confirmation
      if (confirm(`Delete "${convo.title}" permanently?`)) {
        conversations = conversations.filter(c => c.id !== id);
        if (currentChatId === id) {
          currentChatId = null;
          currentMessages = [];
          isNewChat = true;
          chatTitle.textContent = 'AI Support';
          while (messagesContainer.firstChild) messagesContainer.removeChild(messagesContainer.firstChild);
          emptyState.style.display = 'block';
        }
        renderConversations(searchInput.value);
        showToast('Deleted');
      }
    }
  }

  // ----- Quick actions -----
  document.querySelectorAll('.quick-action').forEach(el => {
    el.addEventListener('click', function() {
      chatInput.value = this.dataset.text;
      autoGrow();
      chatInput.focus();
      handleSendMessage();
    });
  });

  // ----- Event listeners -----
  sendBtn.addEventListener('click', handleSendMessage);
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); }
    if (e.key === 'Escape') { chatInput.blur(); }
  });
  newChatBtn.addEventListener('click', newChat);

  document.getElementById('settingsBtn').addEventListener('click', () => settingsModal.classList.add('active'));
  closeModalBtn.addEventListener('click', () => settingsModal.classList.remove('active'));
  settingsModal.addEventListener('click', (e) => { if (e.target === settingsModal) settingsModal.classList.remove('active'); });

  document.getElementById('bellBtn').addEventListener('click', () => showToast('No notifications'));
  document.getElementById('attachBtn').addEventListener('click', () => showToast('Attachment coming soon'));
  document.getElementById('emojiBtn').addEventListener('click', () => showToast('Emoji picker coming soon'));
  document.getElementById('micBtn').addEventListener('click', () => showToast('Voice input coming soon'));

  searchInput.addEventListener('input', () => renderConversations(searchInput.value));

  // keyboard shortcut
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSendMessage();
    }
  });

  // Init
  renderConversations();
  chatInput.focus();
})();