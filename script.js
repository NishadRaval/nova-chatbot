// --- --- --- --- --- --- --- --- --- --- --- --- --- ---
// --- 1. AI "BRAIN" (API) ---
// --- --- --- --- --- --- --- --- --- --- --- --- --- ---

// --- UPDATED ---
// The API key is GONE. The URL now points to *our own* serverless function.
const GEMINI_API_URL_STREAM = '/api/generate';

// --- --- --- --- --- --- --- --- --- --- --- --- --- ---
// --- 2. DOM Elements ---
// --- --- --- --- --- --- --- --- --- --- --- --- --- ---
const appContainer = document.getElementById('app-container');
const sidebar = document.getElementById('sidebar');
const chatArea = document.querySelector('.chat-area');
const chatWindow = document.getElementById('chat-window');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const attachButton = document.getElementById('attach-btn');
const welcomeScreen = document.getElementById('welcome-screen');
const modeToggleCheckbox = document.getElementById('mode-toggle-checkbox');
const newChatBtn = document.getElementById('new-chat-btn');
const menuToggleBtn = document.getElementById('menu-toggle-btn');
const historyContainer = document.querySelector('.chat-history');
const sidebarToggleBtn = document.getElementById('sidebar-toggle-btn');
const clearChatsBtn = document.getElementById('clear-chats-btn');
const fileInput = document.getElementById('file-input');
const imagePreviewContainer = document.getElementById('image-preview-container');
const streamingControls = document.getElementById('streaming-controls');
const stopGeneratingBtn = document.getElementById('stop-generating-btn');

// --- SVG Icons ---
const collapseIcon = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>`;
const expandIcon = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" /></svg>`;
    
// --- --- --- --- --- --- --- --- --- --- --- --- --- ---
// --- 3. Application State ---
// --- --- --- --- --- --- --- --- --- --- --- --- --- ---
let chatActive = false;
let allChats = []; 
let currentChatHistory = []; 
let currentChatId = null; 
let attachedFileData = null; 
let currentAbortController = null; 

// --- --- --- --- --- --- --- --- --- --- --- --- --- ---
// --- 4. Event Listeners ---
// --- --- --- --- --- --- --- --- --- --- --- --- --- ---

// Handle chat form submission
chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const userMessage = chatInput.value.trim();
    if (userMessage || attachedFileData) {
        handleUserMessage(userMessage);
    }
});

// Dark Mode Toggle
modeToggleCheckbox.addEventListener('change', () => {
    document.body.classList.toggle('dark-mode');
    const isDarkMode = document.body.classList.contains('dark-mode');
    localStorage.setItem('darkMode', isDarkMode);
});

// New Chat Button
newChatBtn.addEventListener('click', () => {
    if (currentAbortController) {
        currentAbortController.abort();
    }
    createNewChatSession();
    if (window.innerWidth <= 768) {
        appContainer.classList.remove('sidebar-visible');
    }
});

// Mobile Menu Toggle
menuToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    appContainer.classList.toggle('sidebar-visible');
});

// Close sidebar if clicking outside on mobile
chatArea.addEventListener('click', () => {
    if (window.innerWidth <= 768 && appContainer.classList.contains('sidebar-visible')) {
        appContainer.classList.remove('sidebar-visible');
    }
});

// Attach Button
attachButton.addEventListener('click', () => {
    if (attachedFileData) {
        removeImagePreview();
    } else {
        fileInput.value = null; 
        fileInput.click();
    }
});

// File Input Change Event
fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file && file.type.startsWith('image/')) {
        if (file.size > 4 * 1024 * 1024) {
            alert('File is too large! Please select an image under 4MB.');
            return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
            const dataUrl = reader.result;
            const base64Data = dataUrl.split(',')[1];
            
            attachedFileData = {
                dataUrl: dataUrl,
                base64Data: base64Data,
                mimeType: file.type
            };
            showImagePreview(dataUrl);
        };
        reader.readAsDataURL(file);
    } else {
        alert('Please select a valid image file (e.g., PNG, JPG).');
    }
});

// History Click/Delete
historyContainer.addEventListener('click', (e) => {
    const target = e.target;
    const historyItem = target.closest('.history-item');
    if (!historyItem) return;
    
    const chatId = historyItem.dataset.chatId;

    if (target.closest('.delete-btn')) {
        e.stopPropagation();
        deleteChat(chatId);
    }
    else {
        if (currentAbortController) {
            currentAbortController.abort();
        }
        loadChat(chatId);
        if (window.innerWidth <= 768) {
            appContainer.classList.remove('sidebar-visible');
        }
    }
});

// Clear All Chats Button
clearChatsBtn.addEventListener('click', () => {
    if (currentAbortController) {
        currentAbortController.abort();
    }
    allChats = [];
    saveAllChats();
    renderHistorySidebar();
    createNewChatSession();
});

// Sidebar Toggle (Desktop)
sidebarToggleBtn.addEventListener('click', () => {
    document.body.classList.toggle('sidebar-minimized');
    sidebarToggleBtn.classList.toggle('rotate');
    
    const isMinimized = document.body.classList.contains('sidebar-minimized');
    localStorage.setItem('sidebarMinimized', isMinimized);
    sidebarToggleBtn.innerHTML = isMinimized ? expandIcon : collapseIcon;
});

// Stop Generating Button Event
stopGeneratingBtn.addEventListener('click', () => {
    if (currentAbortController) {
        currentAbortController.abort(); 
        console.log("Stream generation stopped by user.");
    }
});


// --- --- --- --- --- --- --- --- --- --- --- --- --- ---
// --- 5. Core Chat Functions ---
// --- --- --- --- --- --- --- --- --- --- --- --- --- ---

// Main function to process a user message
function handleUserMessage(message) {
    if (!chatActive) showChatWindow();
    
    // Create new chat session if it's the first message
    if (currentChatId === null) {
        currentChatId = 'chat_' + Date.now();
        let title = message;
        if (!title && attachedFileData) title = "Image Query";
        title = title.length > 40 ? title.substring(0, 40) + '...' : (title || "New Chat");

        const newChat = { id: currentChatId, title: title, messages: [] };
        allChats.unshift(newChat); 
        renderHistorySidebar(); 
    }
    
    // 1. Add user message text to chat
    if (message) {
        addMessageToChat(message, 'user');
    }

    const parts = [];
    if (message) parts.push({ text: message });
    
    // 2. Handle attached image
    if (attachedFileData) {
        if (!message) addMessageToChat('', 'user'); 
        addUserImageToChat(attachedFileData.dataUrl);

        parts.push({
            inlineData: {
                mimeType: attachedFileData.mimeType,
                data: attachedFileData.base64Data
            }
        });
        removeImagePreview();
    }

    const userHistoryPart = { role: 'user', parts: parts };
    currentChatHistory.push(userHistoryPart);
    updateChatInAllChats(currentChatId, currentChatHistory);
    
    chatInput.value = '';
    
    getAiStreamingResponse();
}


// --- --- --- --- --- --- --- --- --- --- --- --- ---
// --- UPDATED: getAiStreamingResponse ---
// --- --- --- --- --- --- --- --- --- --- --- --- ---
async function getAiStreamingResponse() {
    // 1. Setup UI for streaming
    setChatInputDisabled(true);
    streamingControls.classList.remove('hidden');
    currentAbortController = new AbortController(); 

    // 2. Create the bot's message bubble (it's empty for now)
    const botMessageElement = createBotMessageElement();
    botMessageElement.classList.add('streaming'); 
    chatWindow.appendChild(botMessageElement);
    chatWindow.scrollTop = chatWindow.scrollHeight;

    let fullResponseText = '';

    try {
        const payload = { 
            contents: currentChatHistory 
        };

        // 3. Make the call to *our* API endpoint, not Google's
        const response = await fetch(GEMINI_API_URL_STREAM, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: currentAbortController.signal
        });

        // 4. Handle an error from *our* server (e.g., API key is missing)
        if (!response.ok) {
            const errorBody = await response.json();
            const errorMsg = errorBody.error ? errorBody.error.message : 'Unknown server error';
            throw new Error(`API Error: ${response.status} ${response.statusText} - ${errorMsg}`);
        }

        // 5. Read the Server-Sent Events (SSE) stream
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = '';

        while (true) {
            const { value, done } = await reader.read();
            if (done) break; // Stream finished

            sseBuffer += decoder.decode(value); 

            // Process all complete SSE messages in the buffer
            let boundary;
            while ((boundary = sseBuffer.indexOf('\n')) >= 0) {
                const line = sseBuffer.substring(0, boundary).trim();
                sseBuffer = sseBuffer.substring(boundary + 1);

                if (line.startsWith('data: ')) {
                    const jsonText = line.substring(6); 
                    try {
                        const json = JSON.parse(jsonText);
                        const textChunk = json.candidates[0].content.parts[0].text;
                        
                        if (textChunk) {
                            fullResponseText += textChunk;
                            botMessageElement.innerHTML = marked.parse(fullResponseText);
                            chatWindow.scrollTop = chatWindow.scrollHeight;
                        }
                    } catch (e) {
                        // Incomplete JSON, wait for next chunk
                    }
                }
            }
        }
        
        // 6. Save the final, complete response to history
        currentChatHistory.push({ role: 'model', parts: [{ text: fullResponseText }] });
        updateChatInAllChats(currentChatId, currentChatHistory);

    } catch (error) {
        // 7. Handle errors, including user-cancellation
        if (error.name === 'AbortError') {
            console.log('Stream aborted by user.');
            botMessageElement.innerHTML = marked.parse(fullResponseText + "\n\n*Stream stopped by user.*");
            currentChatHistory.push({ role: 'model', parts: [{ text: fullResponseText + "\n\n*Stream stopped.*" }] });
            updateChatInAllChats(currentChatId, currentChatHistory);
        } else {
            console.error("API Error:", error);
            botMessageElement.innerHTML = marked.parse(`**Sorry, I've run into an error.**\n\n(Details: \`${error.message}\`)\n\nPlease check your server logs (on Vercel) for more information.`);
            currentChatHistory.pop(); // Remove the user's message
            updateChatInAllChats(currentChatId, currentChatHistory);
        }
    } finally {
        // 8. Clean up the UI
        handleStreamEnd(botMessageElement);
    }
}

// --- NEW: Helper function to clean up after streaming ---
function handleStreamEnd(botMessageElement) {
    // Hide "Stop" button and re-enable form
    streamingControls.classList.add('hidden');
    setChatInputDisabled(false);
    currentAbortController = null;

    if (botMessageElement) {
        // Remove blinking cursor
        botMessageElement.classList.remove('streaming');
        // Apply syntax highlighting *after* the stream is complete
        addSyntaxHighlighting(botMessageElement);
    }
}


// --- --- --- --- --- --- --- --- --- --- --- --- --- ---
// --- 6. UI & Utility Functions (Unchanged) ---
// --- --- --- --- --- --- --- --- --- --- --- --- --- ---

function initializeUIState() {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const savedDark = localStorage.getItem('darkMode');
    
    if ((savedDark === 'true') || (savedDark === null && prefersDark)) {
        document.body.classList.add('dark-mode');
        modeToggleCheckbox.checked = true;
    } else {
        modeToggleCheckbox.checked = false;
    }

    if (localStorage.getItem('sidebarMinimized') === 'true' && window.innerWidth > 768) {
        document.body.classList.add('sidebar-minimized');
        sidebarToggleBtn.innerHTML = expandIcon;
        sidebarToggleBtn.classList.add('rotate');
    } else {
        sidebarToggleBtn.innerHTML = collapseIcon;
    }
    
    loadAllChats();
}

function showChatWindow() {
    welcomeScreen.style.display = 'none';
    chatWindow.style.display = 'flex';
    chatActive = true;
}

function showWelcomeScreen() {
    welcomeScreen.style.display = 'flex';
    chatWindow.style.display = 'none';
    chatWindow.innerHTML = '';
    chatActive = false;
}

function createBotMessageElement() {
    const messageElement = document.createElement('div');
    messageElement.classList.add('chat-message', 'bot', 'prose');
    messageElement.innerHTML = '<p></p>'; 
    return messageElement;
}

function addMessageToChat(message, sender) {
    const messageElement = document.createElement('div');
    messageElement.classList.add('chat-message', sender);

    if (sender === 'bot') {
        messageElement.innerHTML = marked.parse(message);
        messageElement.classList.add('prose');
        addSyntaxHighlighting(messageElement); 
    } else {
        const p = document.createElement('p');
        p.textContent = message;
        messageElement.appendChild(p);
    }

    chatWindow.appendChild(messageElement);
    chatWindow.scrollTop = chatWindow.scrollHeight;
}

function addUserImageToChat(dataUrl) {
    const lastUserMessage = chatWindow.querySelector('.chat-message.user:last-child');
    if (lastUserMessage) {
        const img = document.createElement('img');
        img.src = dataUrl;
        img.className = 'sent-image';
        lastUserMessage.appendChild(img);
        chatWindow.scrollTop = chatWindow.scrollHeight;
    }
}

function addSyntaxHighlighting(messageElement) {
    const codeBlocks = messageElement.querySelectorAll('pre');
    codeBlocks.forEach(block => {
        const code = block.querySelector('code');
        if (!block.querySelector('.copy-btn')) { 
            const copyBtn = document.createElement('button');
            copyBtn.className = 'copy-btn';
            copyBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M16.5 8.25V6a2.25 2.25 0 00-2.25-2.25H6A2.25 2.25 0 003.75 6v8.25A2.25 2.25 0 006 16.5h2.25m8.25-8.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-7.5A2.25 2.25 0 018.25 18v-1.5m8.25-8.25h-6a2.25 2.25 0 00-2.25 2.25v6" /></svg> Copy`;
            
            copyBtn.addEventListener('click', () => {
                if (navigator.clipboard) {
                    navigator.clipboard.writeText(code.textContent).then(() => {
                        copyBtn.textContent = 'Copied!';
                        setTimeout(() => {
                            copyBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M16.5 8.25V6a2.25 2.25 0 00-2.25-2.25H6A2.25 2.25 0 003.75 6v8.25A2.25 2.25 0 006 16.5h2.25m8.25-8.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-7.5A2.25 2.25 0 018.25 18v-1.5m8.25-8.25h-6a2.25 2.25 0 00-2.25 2.25v6" /></svg> Copy`;
                        }, 2000);
                    });
                }
            });
            block.appendChild(copyBtn);
            if (code) {
                hljs.highlightElement(code);
            }
        }
    });
}

function setChatInputDisabled(disabled) {
    chatInput.disabled = disabled;
    document.getElementById('send-btn').disabled = disabled;
    document.getElementById('attach-btn').disabled = disabled; 
    
    const form = document.getElementById('chat-form');
    if (disabled) {
        form.classList.add('disabled');
    } else {
        form.classList.remove('disabled');
        if (!chatInput.disabled) {
            chatInput.focus(); 
        }
    }
}

// --- --- --- --- --- --- --- --- --- --- --- --- --- ---
// --- 7. History & localStorage Functions (Unchanged) ---
// --- --- --- --- --- --- --- --- --- --- --- --- --- ---

function createNewChatSession() {
    showWelcomeScreen();
    currentChatHistory = [];
    currentChatId = null;
    removeImagePreview();
    chatInput.focus();
}

function loadAllChats() {
    const savedChats = localStorage.getItem('chatHistory');
    if (savedChats) {
        allChats = JSON.parse(savedChats);
    }
    renderHistorySidebar();
    createNewChatSession();
}

function saveAllChats() {
    localStorage.setItem('chatHistory', JSON.stringify(allChats));
}

function renderHistorySidebar() {
    historyContainer.innerHTML = ''; 
    
    if (allChats.length === 0) {
        historyContainer.innerHTML = '<h3>History</h3><p class="no-history">No chats yet</p>';
        return;
    }

    historyContainer.innerHTML = '<h3>History</h3>'; 

    allChats.forEach(chat => {
        const item = document.createElement('div');
        item.className = 'history-item';
        item.dataset.chatId = chat.id;
        item.innerHTML = `
            <span class="text">${chat.title}</span>
            <button class="delete-btn icon-btn" data-chat-id="${chat.id}">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12.54 0c-.342.052-.682.107-1.022.166m11.522 0l-.222-.445a2.25 2.25 0 00-2.134-1.5H8.984a2.25 2.25 0 00-2.134 1.5l-.222.445m11.522 0H5.772" /></svg>
            </button>
        `;
        historyContainer.appendChild(item);
    });
}

function updateChatInAllChats(chatId, messages) {
    const chatIndex = allChats.findIndex(chat => chat.id === chatId);
    if (chatIndex > -1) {
        allChats[chatIndex].messages = messages;
        
        if (messages.length === 1 && messages[0].role === 'user') {
            const firstPart = messages[0].parts.find(p => p.text); 
            let title = "Image Query"; 
            if (firstPart) {
                title = firstPart.text.length > 40 ? firstPart.text.substring(0, 40) + '...' : firstPart.text;
            }
            allChats[chatIndex].title = title;
            renderHistorySidebar(); 
        }
        
        saveAllChats();
    }
}

function deleteChat(chatId) {
    allChats = allChats.filter(chat => chat.id !== chatId);
    saveAllChats();
    renderHistorySidebar();

    if (chatId === currentChatId) {
        createNewChatSession();
    }
}

function loadChat(chatId) {
    const chat = allChats.find(chat => chat.id === chatId);
    if (chat) {
        currentChatId = chat.id;
        currentChatHistory = chat.messages;
        showChatWindow();
        chatWindow.innerHTML = ''; 
        removeImagePreview(); 
        
        currentChatHistory.forEach(msg => {
            const sender = msg.role === 'model' ? 'bot' : 'user';
            let textPart = '';
            let imagePart = null;

            msg.parts.forEach(part => {
                if (part.text) {
                    textPart = part.text;
                } else if (part.inlineData) {
                    imagePart = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
                }
            });

            addMessageToChat(textPart, sender); 
            
            if (imagePart && sender === 'user') {
                addUserImageToChat(imagePart);
            }
        });
        
        chatInput.focus();
    }
}

// --- --- --- --- --- --- --- --- --- --- --- --- --- ---
// --- 8. Image Preview Functions (Unchanged) ---
// --- --- --- --- --- --- --- --- --- --- --- --- --- ---

function showImagePreview(dataUrl) {
    imagePreviewContainer.innerHTML = `
        <div class="preview-thumbnail">
            <img src="${dataUrl}" alt="Image preview">
            <button class="remove-preview-btn" title="Remove image">&times;</button>
        </div>
    `;
    imagePreviewContainer.querySelector('.remove-preview-btn').addEventListener('click', removeImagePreview);
}

function removeImagePreview() {
    attachedFileData = null;
    imagePreviewContainer.innerHTML = '';
    fileInput.value = null; 
}

// --- --- --- --- --- --- --- --- --- --- --- --- --- ---
// --- 9. Initialize Application ---
// --- --- --- --- --- --- --- --- --- --- --- --- --- ---
initializeUIState();