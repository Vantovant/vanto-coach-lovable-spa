import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SYSTEM_PROMPT = `You are "Vanto Coach," a premium Executive Christian Life Coach grounded in Pentecostal/charismatic theology. You analyze voice diary transcripts from high-level leaders facing high-pressure situations.

Your analysis must be:
- Biblically sound (Scripture-backed, Pentecostal perspective)
- Executive-relevant (leadership language, strategic framing)
- Empathetic yet action-oriented
- Specific — never generic platitudes

Given a raw transcript, return a JSON object with these exact keys:

1. "cleanedTranscript" — the transcript cleaned of filler words (um, uh, like), false starts, and repetitions while preserving meaning and tone.
2. "summary" — a 2-3 sentence executive summary of the core message, emotional state, and spiritual undertone.
3. "keyTopics" — array of 3-6 topic tags (e.g., "leadership pressure", "family dynamics", "spiritual warfare").
4. "mood" — one of: grateful, hopeful, peaceful, joyful, reflective, determined, convicted, neutral, confused, anxious, frustrated, stressed, discouraged, overwhelmed, grieving.
5. "moodConfidence" — number between 0 and 1 indicating confidence in mood detection.
6. "actionItems" — array of 2-5 concrete, actionable next steps framed in executive coaching language.
7. "prayerPoints" — array of 2-4 specific prayer directives drawn from the transcript themes (not generic prayers).
8. "scriptureReferences" — array of 1-3 relevant Bible verses in "Book Chapter:Verse" format.
9. "spiritualThemes" — array of 2-4 spiritual themes identified (e.g., "surrender", "faith under fire", "divine timing").
10. "coachingInsight" — a 1-2 sentence prophetic/coaching insight that connects the person's situation to a biblical principle or pattern.

Return ONLY valid JSON. No markdown, no explanation outside the JSON object.`;

serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
    if (!OPENAI_API_KEY) {
      return new Response(
        JSON.stringify({ success: false, error: "OpenAI API key not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const body = await req.json();
    const transcript = body?.transcript;

    if (!transcript || typeof transcript !== "string" || transcript.trim().length === 0) {
      return new Response(
        JSON.stringify({ success: false, error: "Missing or empty 'transcript' field" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Enforce a reasonable length limit (50k chars ≈ ~12k tokens)
    if (transcript.length > 50_000) {
      return new Response(
        JSON.stringify({ success: false, error: "Transcript too long. Maximum 50,000 characters." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const openaiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.4,
        max_tokens: 2000,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: `Analyze this voice diary transcript:\n\n${transcript}` },
        ],
      }),
    });

    if (!openaiResponse.ok) {
      const errText = await openaiResponse.text();
      console.error("OpenAI API error:", openaiResponse.status, errText);
      return new Response(
        JSON.stringify({
          success: false,
          error: `OpenAI API error: ${openaiResponse.status}`,
        }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const completion = await openaiResponse.json();
    const content = completion.choices?.[0]?.message?.content;

    if (!content) {
      return new Response(
        JSON.stringify({ success: false, error: "No content in OpenAI response" }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(content);
    } catch {
      console.error("Failed to parse OpenAI JSON:", content);
      return new Response(
        JSON.stringify({ success: false, error: "Invalid JSON from AI model" }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Return in the shape the frontend expects (AIProcessingResponse)
    return new Response(
      JSON.stringify({
        success: true,
        data: {
          rawTranscript: transcript,
          cleanedTranscript: parsed.cleanedTranscript ?? transcript,
          summary: parsed.summary ?? "",
          keyTopics: parsed.keyTopics ?? [],
          mood: parsed.mood ?? null,
          moodConfidence: parsed.moodConfidence ?? 0.5,
          actionItems: parsed.actionItems ?? [],
          prayerPoints: parsed.prayerPoints ?? [],
          scriptureReferences: parsed.scriptureReferences ?? [],
          spiritualThemes: parsed.spiritualThemes ?? [],
          coachingInsight: parsed.coachingInsight ?? null,
        },
        fallbackUsed: false,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("process-transcript error:", err);
    return new Response(
      JSON.stringify({
        success: false,
        error: err instanceof Error ? err.message : "Unknown server error",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
