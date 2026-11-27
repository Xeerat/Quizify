import { generateQuiz } from "./ai.js";

const apiKeyInput = document.querySelector("#apiKey");
const statusEl = document.querySelector("#status");
const generateButton = document.querySelector("#generate");
const saveButton = document.querySelector("#saveKey");

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
}

async function getApiKey() {
  const result = await chrome.storage.local.get("openRouterApiKey");
  return result.openRouterApiKey || "";
}

async function getActivePageText() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("Не удалось определить активную вкладку.");

  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const selectors = ["script", "style", "noscript", "nav", "footer", "header", "aside"];
      const clone = document.body.cloneNode(true);
      selectors.forEach(selector => clone.querySelectorAll(selector).forEach(node => node.remove()));
      return (clone.innerText || document.body.innerText || "").replace(/\s+/g, " ").trim().slice(0, 24000);
    }
  });

  return { tabId: tab.id, text: results?.[0]?.result || "" };
}

async function showQuiz(tabId, quiz) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["content.js"]
  });
  await chrome.tabs.sendMessage(tabId, { type: "QUIZIFY_SHOW_QUIZ", quiz });
}

async function runGeneration() {
  setBusy(true);
  try {
    const apiKey = await getApiKey();
    if (!apiKey) throw new Error("Введи и сохрани OpenRouter API key.");

    setStatus("Читаю текст страницы...");
    const page = await getActivePageText();

    setStatus("Llama создаёт вопросы. Это может занять несколько секунд...");
    const quiz = await generateQuiz(apiKey, page.text);

    setStatus("Тест готов. Открываю его на странице...");
    await showQuiz(page.tabId, quiz);
    setStatus("Готово! Тест открыт поверх страницы.");
  } catch (error) {
    setStatus(error.message || "Неизвестная ошибка.", true);
  } finally {
    setBusy(false);
  }
}

function setBusy(busy) {
  generateButton.disabled = busy;
  saveButton.disabled = busy;
}

saveButton.addEventListener("click", async () => {
  const key = apiKeyInput.value.trim();
  if (!key) {
    setStatus("Вставь API-ключ перед сохранением.", true);
    return;
  }
  await chrome.storage.local.set({ openRouterApiKey: key });
  setStatus("OpenRouter API key сохранён локально.");
});

document.querySelector("#toggleKey").addEventListener("click", () => {
  const isPassword = apiKeyInput.type === "password";
  apiKeyInput.type = isPassword ? "text" : "password";
  document.querySelector("#toggleKey").textContent = isPassword ? "Скрыть" : "Показать";
});

generateButton.addEventListener("click", runGeneration);

getApiKey().then(key => {
  if (key) apiKeyInput.value = key;
});