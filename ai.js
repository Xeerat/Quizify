
const API_URL = "https://openrouter.ai/api/v1/chat/completions";
const MODEL = "openrouter/free";

export async function generateQuiz(apiKey, pageText) {
  if (!apiKey) {
    throw new Error("Сначала добавь OpenRouter API key.");
  }

  if (!pageText || pageText.trim().length < 200) {
    throw new Error("На странице недостаточно текста для создания теста.");
  }

  const systemPrompt = `
Ты — Quizify, помощник для обучения. Создавай тесты только по переданному источнику.
Не добавляй факты, которых нет в источнике. Если информации недостаточно, формулируй
вопросы только по доступному материалу.

Верни только корректный JSON без Markdown и пояснений вокруг JSON.
Структура:
{
  "title": "Краткое название теста",
  "questions": [
    {
      "question": "Текст вопроса",
      "options": ["Вариант A", "Вариант B", "Вариант C", "Вариант D"],
      "correctAnswer": 0,
      "explanation": "Краткое объяснение со ссылкой на смысл исходного текста"
    }
  ]
}

Требования:
- Ровно 10 вопросов.
- У каждого вопроса ровно 4 неповторяющихся варианта.
- correctAnswer — целое число от 0 до 3, индекс правильного варианта.
- Только один правильный ответ.
- Вопросы проверяют понимание материала, а не случайные мелкие детали.
- Объяснение должно объяснять, почему ответ правильный.
- Весь текст теста должен быть на русском языке.
`;

  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://quizify.local",
      "X-OpenRouter-Title": "Quizify"
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.3,
      max_tokens: 8000,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Создай тест по следующему тексту страницы:\n\n${pageText.slice(0, 12000)}`
        }
      ]
    })
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    console.error("OpenRouter error:", data);

    const message = data?.error?.message || "Неизвестная ошибка";
    const code = data?.error?.code || response.status;

    throw new Error(`OpenRouter (${code}): ${message}`);
  }

  const choice = data?.choices?.[0];
  const message = choice?.message;

  let content = message?.content;

  // Поддерживаем строковый и массивный форматы ответа
  if (Array.isArray(content)) {
    content = content
      .filter(item => item.type === "text")
      .map(item => item.text)
      .join("");
  }

  if (typeof content === "string") {
    content = content.trim();
  }

  // Если ответа нет — определяем причину
  if (!content) {
    console.error("OpenRouter returned empty response:", {
      model: data?.model,
      finish_reason: choice?.finish_reason,
      native_finish_reason: choice?.native_finish_reason,
      error: choice?.error,
      usage: data?.usage,
      message
    });

    if (choice?.error) {
      throw new Error(
        `Ошибка провайдера: ${choice.error.message || "неизвестная ошибка"}`
      );
    }

    if (choice?.finish_reason === "length") {
      throw new Error(
        "Модель исчерпала лимит токенов. Попробуй ещё раз."
      );
    }

    if (choice?.finish_reason === "content_filter") {
      throw new Error("Ответ модели заблокирован фильтром.");
    }

    throw new Error(
      `Пустой ответ модели. Причина: ${
        choice?.finish_reason || "неизвестна"
      }. Подробности смотри в консоли браузера.`
    );
  }

  console.log("Модель:", data?.model);
  console.log("Причина завершения:", choice?.finish_reason);
  console.log("Использование токенов:", data?.usage);

  // Убираем Markdown-обрамление
  let raw = content.trim();

  raw = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  // Извлекаем JSON-объект
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");

  if (start === -1 || end === -1 || end < start) {
    console.error("Ответ модели:", content);
    throw new Error("Модель не вернула JSON-объект.");
  }

  const jsonText = raw.slice(start, end + 1);

  // Разбираем JSON
  let quiz;

  try {
    quiz = JSON.parse(jsonText);
  } catch (error) {
    console.error("Некорректный JSON:", jsonText);
    console.error("Ошибка разбора:", error);

    throw new Error(
      "Модель вернула некорректный JSON. Попробуй ещё раз."
    );
  }

  // Проверяем результат
  validateQuiz(quiz);

  return quiz;
}

function validateQuiz(quiz) {
  if (
    !quiz ||
    typeof quiz.title !== "string" ||
    !Array.isArray(quiz.questions)
  ) {
    throw new Error("Ответ модели не соответствует структуре теста.");
  }

  if (quiz.questions.length !== 10) {
    throw new Error(
      `Модель создала ${quiz.questions.length} вопросов вместо 10. Попробуй ещё раз.`
    );
  }

  quiz.questions.forEach((q, index) => {
    if (
      typeof q.question !== "string" ||
      !q.question.trim() ||
      !Array.isArray(q.options) ||
      q.options.length !== 4 ||
      q.options.some(
        option => typeof option !== "string" || !option.trim()
      ) ||
      new Set(q.options.map(option => option.trim())).size !== 4 ||
      !Number.isInteger(q.correctAnswer) ||
      q.correctAnswer < 0 ||
      q.correctAnswer > 3 ||
      typeof q.explanation !== "string" ||
      !q.explanation.trim()
    ) {
      throw new Error(
        `Вопрос №${index + 1} имеет неправильный формат. Попробуй создать тест ещё раз.`
      );
    }
  });
}

export { MODEL };