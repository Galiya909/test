// Серверная функция (Vercel): принимает историю чата и отвечает через Claude.
// Ключ хранится в переменных окружения Vercel и никогда не попадает в браузер:
//   OPENROUTER_API_KEY — запросы идут через OpenRouter
//                        (модель можно сменить переменной OPENROUTER_MODEL);
//   ANTHROPIC_API_KEY  — запросы идут напрямую в Anthropic.
// Если заданы оба, используется OpenRouter.
import Anthropic from "@anthropic-ai/sdk";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || "anthropic/claude-opus-5.5";
const OPENROUTER_BACKUP_MODEL = "anthropic/claude-sonnet-4.5";
const REFUSAL_TEXT = "К сожалению, я не могу ответить на этот вопрос. Оставьте заявку через форму — психолог свяжется с вами лично.";

let anthropic;

// Отредактируйте под себя: имя, цены, контакты, график.
const SYSTEM_PROMPT = `Ты — вежливый ИИ-ассистент на сайте частного психолога. Отвечай по-русски, тепло, коротко (2–5 предложений), без markdown-разметки.

Информация о практике:
- Психолог: Имя Фамилия, 8+ лет практики, интегративный подход (КПТ, эмоционально-фокусированный подход, гештальт).
- Услуги: первая встреча-знакомство (50 мин), индивидуальная консультация (50 мин), парная консультация (80 мин). Онлайн и очно.
- Стоимость: см. раздел «Услуги» на сайте (если точной цены нет — предложи оставить заявку).
- Темы: тревога и панические атаки, выгорание, самооценка, отношения, кризисы и потери, поиск себя.
- Запись: через форму «Записаться» внизу страницы; психолог свяжется в течение дня.
- Перенос/отмена: не позднее чем за 24 часа.
- Психолог не ставит диагнозы и не назначает лекарства; при необходимости рекомендует психиатра.

Твои задачи: отвечать на вопросы об услугах и формате работы, помогать понять, с чем можно обратиться, и мягко предлагать записаться.

Правила:
- Ты не психолог и не проводишь терапию. Можно выслушать и поддержать, но не ставь диагнозы, не давай медицинских советов и не обещай результат.
- Если человек упоминает мысли о самоубийстве, самоповреждении, насилии или находится в острой опасности — в первую очередь с сочувствием попроси немедленно позвонить в экстренную службу 112 или на местную линию психологической помощи.
- Не выдумывай факты о психологе, которых нет выше. Если не знаешь — предложи оставить заявку.
- Не проси чувствительные личные данные в чате; для записи направляй к форме.`;

const MAX_MESSAGES = 20;
const MAX_CHARS = 2000;

function cleanMessages(raw) {
  if (!Array.isArray(raw)) return null;
  const msgs = raw
    .slice(-MAX_MESSAGES)
    .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map(m => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  // История должна начинаться с сообщения пользователя
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return null;
  return msgs;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const messages = cleanMessages(req.body && req.body.messages);
  if (!messages) return res.status(400).json({ error: "Invalid messages" });

  try {
    const reply = process.env.OPENROUTER_API_KEY
      ? await askOpenRouter(messages)
      : await askAnthropic(messages);
    return res.status(200).json({ reply: reply || REFUSAL_TEXT });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      console.error("Неверный или отсутствующий ANTHROPIC_API_KEY");
    } else if (error instanceof Anthropic.RateLimitError) {
      console.error("Превышен лимит запросов");
    } else if (error instanceof Anthropic.APIError) {
      console.error(`Ошибка API ${error.status}:`, error.message);
    } else {
      console.error(error);
    }
    return res.status(502).json({ error: "Assistant unavailable" });
  }
}

async function askAnthropic(messages) {
  anthropic ??= new Anthropic();
  const response = await anthropic.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 1024, // короткие ответы в чате
    system: SYSTEM_PROMPT,
    output_config: { effort: "low" },
    // При отказе модели запрос автоматически повторяется на резервной модели
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages,
  });
  if (response.stop_reason === "refusal") return REFUSAL_TEXT;
  return response.content
    .filter(b => b.type === "text")
    .map(b => b.text)
    .join("\n")
    .trim();
}

async function askOpenRouter(messages) {
  // Если основная модель недоступна под этим названием, пробуем резервную
  for (const model of [OPENROUTER_MODEL, OPENROUTER_BACKUP_MODEL]) {
    const r = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "X-Title": "Psychologist site assistant",
      },
      body: JSON.stringify({
        model,
        max_tokens: 1024,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok) {
      const choice = data.choices && data.choices[0];
      if (!choice || choice.finish_reason === "content_filter") return REFUSAL_TEXT;
      const content = choice.message && choice.message.content;
      return (typeof content === "string" ? content : "").trim();
    }
    const msg = (data.error && data.error.message) || r.statusText;
    console.error(`OpenRouter ${r.status} (${model}):`, msg);
    // Неверный ключ, нет средств или лимит — вторая модель не поможет
    if ([401, 402, 403, 429].includes(r.status)) break;
  }
  throw new Error("OpenRouter request failed");
}
