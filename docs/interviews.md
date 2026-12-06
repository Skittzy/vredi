# Interviews

Two people outside the team, before we wrote code. Verbatim, not paraphrased.

These are problem interviews, not tests of the finished application.

---

## Interview 1

- **Who:** Bozomir, 60, Aerodrom
- **When:** 19.09.2026, 5 min
- **Where:** In front of my building
- **Interviewed by:** Borjan

### What we asked

We asked these five and did not suggest answers.

1. What is in your basement that you have not used in a year?
2. Why is it still there?
3. Have you ever sold something used? What happened?
4. Do you know where a dead microwave goes in this city?
5. If I told you the thing in your basement was worth 4,000 denari, what would you do?

### What they said

> **Q1.** "чевли, ормар, различни даски, рамка од прозор, стари гуми, и некои други глупости"

> **Q2.** "Не сакам да ги фрлам, а некои ствари не знам што да им правам"

> **Q3.** "да. Бев на бувљак"

> **Q4.** "до контејнер"

> **Q5.** "ќе го продадам. Зошто да не?"

### Anything else they volunteered

No additional quote recorded.

---

## Interview 2

- **Who:** Marina, 43, Kisela Voda
- **When:** 18.09.2026, 3 min
- **Where:** Pred Get cafe
- **Interviewed by:** Borjan

### What they said

> **Q1.** "Не знам, некои ствари што не ги користам. Последно едни столици што не ми требаат ги спуштив доле"

> **Q2.** "Сум немала време да ги фрлам"

> **Q3.** "Не"

> **Q4.** "Ваљда во некои одпат за електронски уреди"

> **Q5.** "Да. Некои ствари и за беспари би ги дала само некој да ми ги земе од дома."
---

## What we changed because of this

The point of the interviews is not that we did them. It is that they changed the build.

| What we heard | What we changed | Where |
|---|---|---|
| “Не сакам да ги фрлам, а некои ствари не знам што да им правам.” — Bozomir | We made the result a clear **sell / give away / recycle** decision with a real local destination, instead of only showing a price or telling people to “recycle it.” | `agents/decide.py`, `agents/route.py`, `directory/destinations.json` |
| “Сум немала време да ги фрлам.” — Marina | The current flow starts with one photo and allows at most two focused follow-up questions, rather than a long initial form. | `mobile/App.tsx`, `agents/decide.py` |


## What surprised us

We expected the value of an item to be the main reason people keep it. Instead, Bozomir said he did not want to throw things away because he did not know what to do with them, while Marina said lack of time was why unused chairs stayed downstairs. This showed us that a quick, clear next step matters as much as the estimated price.

# Findings

## Finding 1 — People know they want to remove an item, but not what the correct next action is

Both participants could identify objects they no longer wanted, but were
uncertain whether they should sell, donate, recycle, or throw them away.

## Finding 2 — Knowing where to take the item is a separate problem

Even when participants knew an item should be recycled, they did not always
know the correct physical destination.

## Finding 3 — Users want a simple answer

Participants did not describe wanting detailed technical information. They
wanted a clear recommendation about what to do next.