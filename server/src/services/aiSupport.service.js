const {
  KB_CATEGORIES,
  KB_ARTICLES,
  searchKnowledgeBase,
  detectUrgentEscalationIntent,
  isVietnameseText,
} = require('../data/supportKnowledgeBase');
const { callGeminiJson } = require('../agents/planner/llm.client');

const AI_RATE_LIMIT_MAX = 20;
const AI_RATE_LIMIT_WINDOW_MS = 60_000;

class AiSupportService {
  constructor() {
    this.aiRateBuckets = new Map();
    this.metrics = {
      aiSessionsCount: 0,
      deflectedCount: 0,
      escalatedCount: 0,
      deflectedByArticle: {},
    };
  }

  getKnowledgeBase({ category = 'ALL', q = '' } = {}) {
    const articles = q
      ? searchKnowledgeBase(q, { category, limit: 25 })
      : category && String(category).toUpperCase() !== 'ALL'
      ? KB_ARTICLES.filter((a) => a.category === String(category).toUpperCase())
      : KB_ARTICLES;

    return {
      categories: KB_CATEGORIES,
      articles,
      totalArticles: KB_ARTICLES.length,
    };
  }

  enforceAiRateLimit(userKey) {
    const key = String(userKey || 'anon');
    const now = Date.now();
    const bucket = (this.aiRateBuckets.get(key) || []).filter(
      (ts) => now - ts < AI_RATE_LIMIT_WINDOW_MS
    );
    if (bucket.length >= AI_RATE_LIMIT_MAX) {
      const err = new Error('Too many AI support requests. Please wait a minute before sending more messages.');
      err.code = 'RATE_LIMITED';
      err.statusCode = 429;
      throw err;
    }
    bucket.push(now);
    this.aiRateBuckets.set(key, bucket);
  }

  recordDeflection(articleId = null) {
    this.metrics.deflectedCount += 1;
    if (articleId) {
      this.metrics.deflectedByArticle[articleId] =
        (this.metrics.deflectedByArticle[articleId] || 0) + 1;
    }
    return this.getMetrics();
  }

  recordEscalation() {
    this.metrics.escalatedCount += 1;
  }

  getMetrics() {
    const totalResolved = this.metrics.deflectedCount + this.metrics.escalatedCount;
    const deflectionRate =
      totalResolved > 0
        ? Math.round((this.metrics.deflectedCount / totalResolved) * 100)
        : 0;
    return {
      aiSessionsCount: this.metrics.aiSessionsCount,
      deflectedCount: this.metrics.deflectedCount,
      escalatedCount: this.metrics.escalatedCount,
      deflectionRate,
    };
  }

  buildDeterministicResponse({ message, bookingRef, matchedArticles, urgent, history }) {
    const vi = isVietnameseText(message);
    const turnCount = (Array.isArray(history) ? history.length : 0) + 1;

    if (urgent.needsHuman) {
      return {
        reply: vi
          ? `Tôi nhận thấy đây là trường hợp cần chuyên viên xử lý trực tiếp (${urgent.reason}${bookingRef ? ` · mã ${bookingRef}` : ''}). Bạn hãy bấm nút **"Chuyển nhân viên hỗ trợ trực tiếp"** bên dưới — tôi sẽ đính kèm sẵn tóm tắt cuộc trò chuyện${bookingRef ? ` và mã ${bookingRef}` : ''} để nhân viên ưu tiên xử lý ngay.`
          : `This looks like an urgent case that requires a Live Support Specialist (${urgent.reason}${bookingRef ? ` · Ref ${bookingRef}` : ''}). Tap **"Connect to Live Agent"** below — I will automatically attach a full summary${bookingRef ? ` and booking reference ${bookingRef}` : ''} so our desk can resolve it right away.`,
        resolvedByDocs: false,
        needsHumanAgent: true,
        escalationReason: urgent.reason,
        suggestedCategory: urgent.category || 'GENERAL',
        suggestedArticles: matchedArticles.slice(0, 2).map((a) => ({
          id: a.id,
          title: a.title,
          category: a.category,
          summary: a.summary,
          steps: a.steps,
        })),
        quickReplies: vi
          ? ['Chuyển nhân viên ngay', 'Kiểm tra trạng thái hoàn tiền']
          : ['Connect to Live Agent', 'Check refund timeline'],
        source: 'KB_DETERMINISTIC',
      };
    }

    if (matchedArticles.length > 0) {
      const top = matchedArticles[0];
      const stepsText = Array.isArray(top.steps) && top.steps.length > 0
        ? `\n\n${top.steps.map((s, idx) => `${idx + 1}. ${s}`).join('\n')}`
        : '';

      const reply = vi
        ? `Tôi đã tìm thấy hướng dẫn chính thức trong tài liệu Nomadix cho câu hỏi của bạn (**${top.title}**):\n\n${top.answer}${stepsText}\n\nHướng dẫn này đã giải quyết vấn đề của bạn chưa?`
        : `I found the official Nomadix guide for your question (**${top.title}**):\n\n${top.answer}${stepsText}\n\nDid this guide solve your issue?`;

      return {
        reply,
        resolvedByDocs: true,
        needsHumanAgent: false,
        escalationReason: null,
        suggestedCategory: top.category,
        suggestedArticles: matchedArticles.slice(0, 3).map((a) => ({
          id: a.id,
          title: a.title,
          category: a.category,
          summary: a.summary,
          steps: a.steps,
        })),
        quickReplies: matchedArticles.slice(1, 3).map((a) => a.title),
        source: 'KB_DETERMINISTIC',
      };
    }

    const canOfferHuman = turnCount >= 2;
    return {
      reply: vi
        ? 'Tôi chưa tìm thấy bài hướng dẫn khớp hoàn toàn với câu hỏi này. Bạn có thể mô tả rõ hơn tên màn hình (Flights, Hotels, Plan, Squad, Expenses, Explore...) hoặc mã đặt chỗ (PNR/HTL) để tôi tra cứu chính xác, hoặc yêu cầu nhân viên hỗ trợ nếu đang gặp sự cố khẩn cấp.'
        : 'I could not find an exact match in our documentation yet. Could you share which section you are using (Flights, Hotels, Plan, Squad, Expenses, Explore) or your booking reference (PNR/HTL)? If you still need personal assistance, you can escalate to a Live Specialist below.',
      resolvedByDocs: false,
      needsHumanAgent: canOfferHuman,
      escalationReason: canOfferHuman ? 'UNRESOLVED_AFTER_DOCS' : null,
      suggestedCategory: 'GENERAL',
      suggestedArticles: [],
      quickReplies: vi
        ? ['Đổi / hoàn vé máy bay', 'Mời bạn & quyền VIEWER', 'Chia tiền nhóm']
        : ['Flight refund & changes', 'Squad invite & VIEWER role', 'Group bill splitting'],
      source: 'KB_DETERMINISTIC',
    };
  }

  async chat({ userId, message, history = [], bookingRef = null }) {
    const cleanMsg = String(message || '').trim();
    if (!cleanMsg) {
      const err = new Error('Message is required');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    this.enforceAiRateLimit(userId || 'guest');
    this.metrics.aiSessionsCount += 1;

    const matchedArticles = searchKnowledgeBase(cleanMsg, { limit: 4 });
    const urgent = detectUrgentEscalationIntent(cleanMsg, bookingRef);

    // Always use deterministic grounded response in Jest tests or when GEMINI_API_KEY is absent
    const canUseGemini =
      process.env.NODE_ENV !== 'test' &&
      Boolean(process.env.GEMINI_API_KEY) &&
      !process.env.JEST_WORKER_ID;

    if (!canUseGemini) {
      return this.buildDeterministicResponse({
        message: cleanMsg,
        bookingRef,
        matchedArticles,
        urgent,
        history,
      });
    }

    try {
      const kbContext = matchedArticles.length
        ? matchedArticles
            .map(
              (a) =>
                `[ID: ${a.id} | Category: ${a.category}] ${a.title}\nSummary: ${a.summary}\nAnswer: ${a.answer}\nSteps: ${(a.steps || []).join(' | ')}`
            )
            .join('\n\n')
        : 'No direct KB article matched.';

      const recentHistory = (Array.isArray(history) ? history.slice(-6) : [])
        .map((h) => `${h.role === 'assistant' ? 'AI' : 'USER'}: ${String(h.content || '').slice(0, 300)}`)
        .join('\n');

      const systemPrompt = `You are the Nomadix Official Tier-1 AI Support Assistant.
Your mission is to solve traveler questions accurately using ONLY the grounded Nomadix Knowledge Base provided below so human support agents are reserved strictly for genuine emergencies or complex booking/payment issues.

RULES:
1. Reply in the EXACT same language as the user's message (Vietnamese if they wrote in Vietnamese, English if they wrote in English).
2. Be concise, warm, clear, and give numbered steps grounded ONLY in the KB context. NEVER invent fake features, phone numbers, or refund promises.
3. Set "resolvedByDocs": true and "needsHumanAgent": false whenever the KB answers the user's question clearly (e.g., how to invite friends, VIEWER permissions, AI planner, packing list, bill splitting, privacy/explore, reporting fake posts, XP/badges, password reset).
4. Set "needsHumanAgent": true ONLY when the user has a genuine human-needed issue (double charge / payment dispute, airline cancellation emergency, refund stuck/failed, account locked/hacked, or unresolved after trying docs).
5. Return strictly valid JSON matching:
{
  "reply": "string",
  "resolvedByDocs": true | false,
  "needsHumanAgent": true | false,
  "escalationReason": null | "PAYMENT_DISPUTE" | "BOOKING_EMERGENCY" | "REFUND_DISPUTE" | "ACCOUNT_LOCK" | "UNRESOLVED_AFTER_DOCS",
  "suggestedCategory": "BOOKING" | "PLANNER" | "SQUAD" | "EXPENSES" | "PRIVACY_EXPLORE" | "GAMIFICATION" | "ACCOUNT" | "REFUND_REQUEST" | "GENERAL",
  "suggestedArticleIds": ["kb-..."],
  "quickReplies": ["short follow-up question 1", "short follow-up question 2"]
}`;

      const userPrompt = `GROUNDED NOMADIX KNOWLEDGE BASE:
${kbContext}

ATTACHED BOOKING REF: ${bookingRef || 'None'}
CONVERSATION HISTORY:
${recentHistory || 'None'}

LATEST USER MESSAGE:
${cleanMsg}`;

      const llmResult = await callGeminiJson({
        systemPrompt,
        userPrompt,
        timeoutMs: 12000,
      });

      const suggestedIds = Array.isArray(llmResult?.suggestedArticleIds)
        ? llmResult.suggestedArticleIds
        : [];
      const suggestedArticles = (
        suggestedIds.length > 0
          ? KB_ARTICLES.filter((a) => suggestedIds.includes(a.id))
          : matchedArticles.slice(0, 3)
      ).map((a) => ({
        id: a.id,
        title: a.title,
        category: a.category,
        summary: a.summary,
        steps: a.steps,
      }));

      const needsHuman = Boolean(urgent.needsHuman || llmResult?.needsHumanAgent);
      return {
        reply: String(llmResult?.reply || '').trim() || this.buildDeterministicResponse({ message: cleanMsg, bookingRef, matchedArticles, urgent, history }).reply,
        resolvedByDocs: needsHuman ? false : Boolean(llmResult?.resolvedByDocs ?? matchedArticles.length > 0),
        needsHumanAgent: needsHuman,
        escalationReason: urgent.reason || llmResult?.escalationReason || null,
        suggestedCategory: urgent.category || llmResult?.suggestedCategory || matchedArticles[0]?.category || 'GENERAL',
        suggestedArticles,
        quickReplies: Array.isArray(llmResult?.quickReplies) ? llmResult.quickReplies.slice(0, 3) : [],
        source: 'GEMINI_RAG_AI',
      };
    } catch (_) {
      return this.buildDeterministicResponse({
        message: cleanMsg,
        bookingRef,
        matchedArticles,
        urgent,
        history,
      });
    }
  }
}

module.exports = new AiSupportService();
