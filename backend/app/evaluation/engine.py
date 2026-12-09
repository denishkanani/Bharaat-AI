from __future__ import annotations

EVAL_DOMAINS = (
    "advanced_math",
    "logical_reasoning",
    "programming",
    "scientific_reasoning",
    "complex_problem_solving",
)


def compute_five_question_score(domain_scores: dict[str, float]) -> dict[str, object]:
    clamped = {d: max(0.0, min(20.0, float(domain_scores.get(d, 0.0)))) for d in EVAL_DOMAINS}
    return {
        "overall_score": round(sum(clamped.values()), 2),
        "max_score": 100.0,
        "domains": clamped,
        "disclaimer": "Five-question diagnostic score; not a universal intelligence metric.",
    }
