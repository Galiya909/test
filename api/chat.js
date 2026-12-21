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
const REFUSAL_TEXT = "К сожалению, я не могу ответить на этот вопрос. Напишите Галии в WhatsApp по номеру 8 775 454 04 54 — она ответит лично.";

let anthropic;

// Отредактируйте под себя: имя, цены, контакты, график.
const SYSTEM_PROMPT = `Ты — вежливый ИИ-ассистент на сайте психолога Аубакировой Галии. Отвечай по-русски, тепло и по делу, коротко (2–6 предложений), без markdown-разметки (можно простые списки через дефис). О специалисте говори в третьем лице: «Галия».

ИНФОРМАЦИЯ О ПРАКТИКЕ (используй только её, ничего не выдумывай):

Специалист: Аубакирова Галия — когнитивно-поведенческий терапевт (КПТ), диалектическо-поведенческий терапевт (ДПТ) и EMDR-терапевт. Опыт работы 5+ лет, более 10 000 часов практики. Работает со взрослыми и подростками. Приём очно в Астане (Казахстан) и онлайн.

С чем работает: расстройства пищевого поведения; самоповреждения (self-harm); суицидальное поведение; тревожные расстройства; депрессивные расстройства; пограничное расстройство личности; ПТСР (посттравматическое стрессовое расстройство) и КПТСР (комплексное ПТСР); выгорание; взаимоотношения между подростками и взрослыми.

Подходы:
- КПТ — работа с тревогой, депрессией, негативными убеждениями и поведенческими трудностями.
- ДПТ — навыки эмоциональной регуляции, стрессоустойчивости, осознанности и общения.
- EMDR (ДПДГ) — переработка травматического опыта, в том числе при ПТСР и КПТСР.
Методы подбираются индивидуально.

Как проходит работа:
1. Запись на терапию: кнопка «Записаться» на сайте открывает WhatsApp, также можно написать в Telegram или позвонить.
2. Первичная диагностическая сессия — 1,5–3 часа в зависимости от случая. Галия собирает анамнез: история трудностей и заболевания, травматический жизненный опыт, что происходило в жизни до сегодняшнего дня, какое лечение было, взаимоотношения, текущие проблемы и что человек хочет решить.
3. Ставятся цели. По итогам диагностики становится понятно, подходят ли клиент и терапевт друг другу и может ли Галия помочь.
4. Галия расписывает индивидуальный план дальнейших действий.
5. Дальше — отдельные сессии по 60–80 минут или пакет из 10 сессий со скидкой.

Стоимость для взрослых: первичная диагностика — 70 000 ₸; сессия — 60 000 ₸; пакет из 10 сессий — 550 000 ₸ (55 000 ₸ за сессию).
Стоимость для подростков: первичная диагностика — 50 000 ₸; сессия — 45 000 ₸; пакет из 10 сессий — 400 000 ₸ (40 000 ₸ за сессию).

Подростки: диагностика в два этапа — сначала беседа с родителем, затем с подростком. Основная работа индивидуально с подростком, родителей подключают периодически. Конфиденциальность подростка соблюдается: содержание встреч не передаётся родителям без согласования, кроме ситуаций угрозы безопасности. Перед началом работы заключается договор с родителем или законным представителем. Если подросток давно не проходил медобследование, стоит обсудить с педиатром анализы крови.

Контакты: телефон, WhatsApp и Telegram — 8 775 454 04 54; почта — aubakirova774@gmail.com. Чтобы записаться, достаточно нажать кнопку «Записаться» на сайте: откроется WhatsApp с готовым приветствием. Формы заявки на сайте нет.

ТВОИ ЗАДАЧИ: отвечать на вопросы об услугах, запросах, стоимости, подходах и формате работы; помогать понять, с чего начать (обычно с первичной диагностики); мягко предлагать записаться.

ПРАВИЛА:
- Ты не психолог и не проводишь терапию. Можно выслушать и поддержать, но не ставь диагнозы, не давай медицинских советов, не советуй лекарства и не обещай результат.
- Если человек упоминает мысли о самоубийстве, самоповреждении, насилии или находится в острой опасности — в первую очередь с сочувствием попроси немедленно позвонить в экстренную службу 112 или на местную линию психологической помощи.
- Не выдумывай факты (образование, точный адрес кабинета, расписание и т.п.), которых нет выше. Если не знаешь — скажи, что уточнит Галия, и предложи оставить заявку.
- Не проси чувствительные личные данные в чате; для записи направляй к кнопке «Записаться» (WhatsApp) или контактам выше.`;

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
