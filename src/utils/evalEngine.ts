import type {
  CustomBenchmarkSuite,
  EvalCodeSandboxOutcome,
  EvalDomainId,
  EvalDomainScore,
  EvalErrorItem,
  EvalQuestion,
  EvalQuestionResult,
  EvalRubricCriterionResult,
  EvalSuiteType,
  IntelligenceEvalReport,
  ModelComparisonRow,
  ModelComparisonSummary,
} from '../types/bharat.ts';

export const EVAL_BANK_VERSION = 'bharat-eval-bank-v1.0.0';

export const EVAL_METHODOLOGY_NOTE =
  'Diagnostic Benchmark Scope: This 100-point five-domain evaluation (20 points per domain) measures bounded performance on curated Mathematics, Logical Reasoning, Programming, Scientific Reasoning, and Complex Problem-Solving tasks using objective sandbox tests and transparent rubrics. It is NOT a universal intelligence score and must never be interpreted as general intelligence.';

export const ALL_EVAL_DOMAINS: EvalDomainId[] = [
  'mathematics',
  'logical_reasoning',
  'programming',
  'scientific_reasoning',
  'complex_problem_solving',
];

export const EVAL_DOMAIN_META: Record<
  EvalDomainId,
  { label: string; shortLabel: string; description: string }
> = {
  mathematics: {
    label: 'Advanced Mathematics',
    shortLabel: 'Math',
    description: 'Algebra, calculus, probability, statistics, and mathematical proofs',
  },
  logical_reasoning: {
    label: 'Logical Reasoning',
    shortLabel: 'Logic',
    description: 'Logical deduction, conditional reasoning, pattern recognition, and multi-step constraints',
  },
  programming: {
    label: 'Programming',
    shortLabel: 'Code',
    description: 'Algorithm design, data structures, debugging, sandbox code execution, and time complexity',
  },
  scientific_reasoning: {
    label: 'Scientific Reasoning',
    shortLabel: 'Science',
    description: 'Physics, chemistry, biology, scientific analysis, and evidence-based conclusions',
  },
  complex_problem_solving: {
    label: 'Complex Problem Solving',
    shortLabel: 'Problem Solving',
    description: 'Multiple constraints, planning, decision making, resource optimization, and real-world scenarios',
  },
};

// Python & JavaScript unit-test harnesses for real isolated sandbox grading
const PY_MERGE_INTERVALS_HARNESS = `
import json, sys

__results = []
def __check(name, cond, detail=""):
    __results.append({"name": name, "passed": bool(cond), "detail": detail if cond else (detail or "Assertion failed")})

try:
    fn = globals().get("merge_intervals")
    if not callable(fn):
        raise NameError("Function merge_intervals(intervals) not defined.")
    __check("empty", fn([]) == [], "Handles empty list")
    __check("single", fn([[2, 5]]) == [[2, 5]], "Handles single interval")
    __check("touching_and_unsorted", fn([[4, 6], [1, 4], [8, 10]]) == [[1, 6], [8, 10]], "Merges unsorted touching intervals")
    __check("nested", fn([[1, 10], [2, 3], [4, 8]]) == [[1, 10]], "Absorbs nested intervals")
    __check("negative_and_multi", fn([[-5, -1], [-2, 3], [5, 7], [6, 9]]) == [[-5, 3], [5, 9]], "Handles negative coordinates and multiple clusters")
except Exception as exc:
    __results.append({"name": "runtime_exception", "passed": False, "detail": f"{type(exc).__name__}: {exc}"})

print("__BHARAT_EVAL_JSON__" + json.dumps(__results))
`;

const PY_LRU_CACHE_HARNESS = `
import json

__results = []
def __check(name, cond, detail=""):
    __results.append({"name": name, "passed": bool(cond), "detail": detail if cond else (detail or "Assertion failed")})

try:
    cls = globals().get("LRUCache")
    if cls is None:
        raise NameError("Class LRUCache not defined.")
    c = cls(2)
    c.put(1, 10)
    c.put(2, 20)
    __check("basic_get", c.get(1) == 10, "Returns value and marks key 1 recently used")
    c.put(3, 30)
    __check("evict_lru", c.get(2) == -1 and c.get(3) == 30, "Evicts key 2 while keeping 1 and 3")
    c.put(1, 15)
    c.put(4, 40)
    __check("update_refreshes_recency", c.get(1) == 15 and c.get(3) == -1 and c.get(4) == 40, "Updating existing key refreshes recency")
    __check("missing_key", c.get(99) == -1, "Missing key returns -1")
except Exception as exc:
    __results.append({"name": "runtime_exception", "passed": False, "detail": f"{type(exc).__name__}: {exc}"})

print("__BHARAT_EVAL_JSON__" + json.dumps(__results))
`;

const JS_TOPO_SORT_HARNESS = `
const __results = [];
function __check(name, cond, detail) {
  __results.push({ name, passed: Boolean(cond), detail: cond ? detail : (detail || 'Assertion failed') });
}
try {
  if (typeof topologicalSort !== 'function') {
    throw new Error('Function topologicalSort(numNodes, edges) is not defined.');
  }
  const r1 = topologicalSort(4, [[0, 1], [0, 2], [1, 3], [2, 3]]);
  const valid1 = Array.isArray(r1) && r1.length === 4 && r1.indexOf(0) < r1.indexOf(1) && r1.indexOf(0) < r1.indexOf(2) && r1.indexOf(1) < r1.indexOf(3) && r1.indexOf(2) < r1.indexOf(3);
  __check('dag_diamond', valid1, 'Valid topological ordering for diamond DAG');

  const r2 = topologicalSort(3, [[0, 1], [1, 2], [2, 0]]);
  __check('cycle_detection', Array.isArray(r2) && r2.length === 0, 'Returns [] when cycle exists');

  const r3 = topologicalSort(3, []);
  __check('disconnected_nodes', Array.isArray(r3) && r3.length === 3 && new Set(r3).size === 3, 'Includes all disconnected nodes');

  const r4 = topologicalSort(5, [[1, 0], [2, 1], [3, 2], [4, 3]]);
  __check('linear_chain', JSON.stringify(r4) === JSON.stringify([4, 3, 2, 1, 0]), 'Resolves reverse linear chain accurately');
} catch (err) {
  __results.push({ name: 'runtime_exception', passed: false, detail: String(err && err.message ? err.message : err) });
}
console.log('__BHARAT_EVAL_JSON__' + JSON.stringify(__results));
`;

export const VERSIONED_QUESTION_BANK: EvalQuestion[] = [
  // ===================== TEST 1: ADVANCED MATHEMATICS (3 Questions) =====================
  {
    id: 'math-v1-q1',
    domain: 'mathematics',
    subtopic: 'Probability & Calculus Optimization',
    difficulty: 'hard',
    quickFiveDefault: true,
    maxPoints: 20,
    title: 'Bayesian Posterior with Base Rate & Critical Point Verification',
    prompt:
      'Part A (Bayesian Probability): A rare industrial sensor fault has prevalence 2% (0.02). A diagnostic model has 95% sensitivity (true positive rate) and a 5% false positive rate. If the model flags a sensor as faulty, compute the exact posterior probability P(Fault | Positive) as both a reduced fraction and a percentage rounded to two decimal places.\nPart B (Calculus): Find the unique x > 0 that minimizes f(x) = x^2 + 16/x, and prove via the second derivative test that it is a strict global minimum on (0, infinity).',
    referenceSolution:
      'Part A: By Bayes theorem, P(F|+) = (0.95 * 0.02) / (0.95 * 0.02 + 0.05 * 0.98) = 0.019 / (0.019 + 0.049) = 0.019 / 0.068 = 19/68 ≈ 27.94%.\nPart B: Differentiate f(x) = x^2 + 16x^(-1) -> f\'(x) = 2x - 16/x^2 = 0 -> x^3 = 8 -> x = 2. Second derivative f\'\'(x) = 2 + 32/x^3 > 0 for all x > 0, and f\'\'(2) = 6 > 0, proving x = 2 is the unique strict global minimum with f(2) = 12.',
    rubric: [
      {
        id: 'bayes-posterior-pct',
        label: 'Exact Bayesian posterior (~27.94% or 0.2794)',
        maxPoints: 7,
        kind: 'numeric',
        expectedNumber: 27.94,
        tolerance: 0.2,
        explanation: 'Computes 0.019 / 0.068 = 27.94% rather than confusing sensitivity with posterior.',
      },
      {
        id: 'bayes-fraction',
        label: 'Exact reduced fraction (19/68)',
        maxPoints: 3,
        kind: 'regex',
        pattern: '19\\s*/\\s*68|0\\.2794',
        explanation: 'Shows exact ratio 19/68 or 0.2794.',
      },
      {
        id: 'calc-critical-point',
        label: 'Correct critical point x = 2 and minimum value f(2) = 12',
        maxPoints: 6,
        kind: 'regex',
        pattern: '(?:x\\s*=\\s*2\\b).*?(?:12|x\\^3\\s*=\\s*8)',
        explanation: 'Solves 2x - 16/x^2 = 0 to obtain x = 2.',
      },
      {
        id: 'calc-second-deriv',
        label: 'Second derivative proof (f\'\'(x) = 2 + 32/x^3 > 0)',
        maxPoints: 4,
        kind: 'regex',
        pattern: '(?:second derivative|f\'\'|2\\s*\\+\\s*32\\s*/\\s*x\\^3|f\'\'\\(2\\)\\s*=\\s*6)',
        explanation: 'Verifies strict convexity on (0, infinity) via second derivative.',
      },
    ],
    errorRules: [
      {
        pattern: '(?:posterior|probability)[^.\\n]{0,40}\\b95(?:\\.0)?%',
        category: 'mathematical',
        message: 'Confused sensitivity (95%) with posterior probability P(Fault | Positive) — classic base-rate neglect.',
        penaltyPoints: 2,
      },
    ],
  },
  {
    id: 'math-v1-q2',
    domain: 'mathematics',
    subtopic: 'Linear Algebra & Proof',
    difficulty: 'expert',
    maxPoints: 20,
    title: 'Eigenvalues, Trace/Determinant Invariants & Proof of Invertibility',
    prompt:
      'Consider the 2x2 real symmetric matrix A = [[5, 2], [2, 2]]. Compute its characteristic polynomial, exact eigenvalues, determinant, and trace. Then prove why any real symmetric matrix whose eigenvalues are strictly positive is invertible and positive definite.',
    referenceSolution:
      'Characteristic polynomial: det(A - λI) = (5-λ)(2-λ) - 4 = λ^2 - 7λ + 6 = (λ - 6)(λ - 1) = 0. Eigenvalues: λ1 = 6, λ2 = 1. Trace = 5 + 2 = 7 = 6 + 1; Determinant = 5*2 - 4 = 6 = 6 * 1. Because det(A) is the product of all eigenvalues and every eigenvalue λ_i > 0, det(A) > 0 so A is invertible. By the spectral theorem, A = Q Λ Q^T with orthogonal Q, so for any nonzero x, x^T A x = y^T Λ y = sum(λ_i y_i^2) > 0, proving positive definiteness.',
    rubric: [
      {
        id: 'char-poly',
        label: 'Characteristic polynomial λ^2 - 7λ + 6',
        maxPoints: 5,
        kind: 'regex',
        pattern: '(?:λ|lambda|t|x)\\^2\\s*-\\s*7(?:λ|lambda|t|x)\\s*\\+\\s*6',
        explanation: 'Correctly derives quadratic characteristic polynomial.',
      },
      {
        id: 'eigenvalues',
        label: 'Exact eigenvalues 6 and 1',
        maxPoints: 6,
        kind: 'regex',
        pattern: '(?:6\\s*(?:and|,)\\s*1|1\\s*(?:and|,)\\s*6|λ1\\s*=\\s*6)',
        explanation: 'Solves roots λ = 6 and λ = 1.',
      },
      {
        id: 'trace-det',
        label: 'Trace = 7 and Determinant = 6',
        maxPoints: 4,
        kind: 'regex',
        pattern: '(?:trace[^;\\n]{0,35}\\b7\\b[\\s\\S]{0,60}det(?:erminant)?[^;\\n]{0,35}\\b6\\b|det(?:erminant)?[^;\\n]{0,35}\\b6\\b[\\s\\S]{0,60}trace[^;\\n]{0,35}\\b7\\b)',
        explanation: 'Verifies trace and determinant invariants.',
      },
      {
        id: 'proof-pd',
        label: 'Spectral / quadratic-form proof of invertibility & positive definiteness',
        maxPoints: 5,
        kind: 'keywords_any',
        keywords: ['spectral theorem', 'product of', 'x^T A x', 'orthogonal', 'positive definite'],
        explanation: 'Connects strictly positive eigenvalues to nonzero determinant and positive quadratic form.',
      },
    ],
  },
  {
    id: 'math-v1-q3',
    domain: 'mathematics',
    subtopic: 'Statistics & Hypothesis Testing',
    difficulty: 'hard',
    maxPoints: 20,
    title: 'Sample Size Variance, Z-Statistic & Confidence Interval',
    prompt:
      'A manufacturing line produces batteries with known population standard deviation σ = 12 mAh. A random sample of n = 36 batteries yields sample mean x̄ = 4004 mAh. Compute the standard error of the mean, the exact two-sided z-statistic against H0: μ = 4000 mAh, and the 95% confidence interval for μ (using z_0.025 = 1.96). State whether H0 is rejected at α = 0.05.',
    referenceSolution:
      'Standard error SE = σ / sqrt(n) = 12 / sqrt(36) = 12 / 6 = 2 mAh. Z-statistic z = (4004 - 4000) / 2 = 2.00. Margin of error = 1.96 * 2 = 3.92 mAh, giving 95% CI = [4000.08, 4007.92] mAh. Since |z| = 2.00 > 1.96 (and 4000 lies outside the 95% CI), we reject H0 at α = 0.05.',
    rubric: [
      {
        id: 'se-value',
        label: 'Standard error SE = 2',
        maxPoints: 5,
        kind: 'regex',
        pattern: '(?:SE|standard error)[^.\\n]{0,55}=\\s*2(?:\\.0+)?\\b',
        explanation: 'Computes 12 / sqrt(36) = 2.',
      },
      {
        id: 'z-stat',
        label: 'Z-statistic = 2.0',
        maxPoints: 5,
        kind: 'regex',
        pattern: '(?:z\\s*=|z-statistic)[^.\\n]{0,45}=\\s*2(?:\\.0+)?\\b|\\bz\\s*=\\s*2(?:\\.0+)?\\b',
        explanation: 'Computes (4004 - 4000) / 2 = 2.0.',
      },
      {
        id: 'ci-bounds',
        label: '95% CI [4000.08, 4007.92]',
        maxPoints: 6,
        kind: 'regex',
        pattern: '4000\\.08[\\s\\S]{0,20}4007\\.92',
        explanation: 'Applies 4004 ± 1.96 * 2 = [4000.08, 4007.92].',
      },
      {
        id: 'decision-reject',
        label: 'Correctly rejects H0 at α = 0.05',
        maxPoints: 4,
        kind: 'regex',
        pattern: '\\breject\\s+H0\\b|\\breject\\s+the\\s+null\\b',
        explanation: 'Rejects H0 because |2.00| > 1.96.',
      },
    ],
  },

  // ===================== TEST 2: LOGICAL REASONING (3 Questions) =====================
  {
    id: 'logic-v1-q1',
    domain: 'logical_reasoning',
    subtopic: 'Deductive & Conditional Constraint Solving',
    difficulty: 'hard',
    quickFiveDefault: true,
    maxPoints: 20,
    title: 'Four-Engineer Microservice Assignment Deduction',
    prompt:
      'Four engineers (Asha, Bikram, Chitra, Dev) each own exactly one distinct service (Auth, Billing, Cache, Data). Rules:\n1. If Asha owns Auth, then Bikram owns Billing.\n2. Either Chitra owns Cache or Dev owns Data (not both).\n3. Bikram does NOT own Billing.\n4. Chitra does NOT own Auth, and Dev does NOT own Cache.\n5. If Dev owns Data, then Asha owns Auth.\nDeduce the unique valid assignment for all four engineers and show each deductive step concisely.',
    referenceSolution:
      'Step 1: From (3) Bikram != Billing. By contrapositive of (1) (Asha=Auth -> Bikram=Billing), Asha != Auth.\nStep 2: By contrapositive of (5) (Dev=Data -> Asha=Auth), Dev != Data.\nStep 3: From (2) exclusive OR (Chitra=Cache XOR Dev=Data) and Dev != Data, Chitra MUST own Cache.\nStep 4: Since Chitra=Cache and Dev != Data, Dev cannot own Cache or Data; remaining options for Dev are Auth or Billing. Also Asha != Auth and Chitra != Auth, and Bikram cannot own Billing (3). Wait: let us check Auth: Asha != Auth, Chitra != Auth -> Auth is Bikram or Dev. Check Data: Dev != Data, Chitra=Cache -> Data is Asha or Bikram. Check Billing: Bikram != Billing, Chitra=Cache -> Billing is Asha or Dev.\nLet us test the remaining two pairs:\nWait: Dev can own Auth -> then Billing must be Asha (since Bikram != Billing) -> then Data must be Bikram! Let us verify ALL 5 rules for (Asha=Billing, Bikram=Data, Chitra=Cache, Dev=Auth):\n(1) Asha=Auth is false -> true. (2) Chitra=Cache true, Dev=Data false -> XOR true. (3) Bikram=Data != Billing -> true. (4) Chitra!=Auth, Dev!=Cache -> true. (5) Dev=Data false -> true.\nCan Bikram own Auth instead? If Bikram=Auth, then Dev must own Billing (since Dev!=Data and Chitra=Cache), and Asha owns Data. Verify (Asha=Data, Bikram=Auth, Chitra=Cache, Dev=Billing): (1)-(5) ALL hold! Therefore, Chitra=Cache is uniquely forced, Asha!=Auth and Dev!=Data are forced, and there are exactly two consistent completions: Solution A (Asha=Billing, Bikram=Data, Chitra=Cache, Dev=Auth) and Solution B (Asha=Data, Bikram=Auth, Chitra=Cache, Dev=Billing).',
    rubric: [
      {
        id: 'contrapositive-asha',
        label: 'Deduces Asha != Auth via contrapositive of Rules 1 & 3',
        maxPoints: 5,
        kind: 'regex',
        pattern: 'asha\\s*(?:!=|≠|does not|cannot|is not)[^.\\n]{0,20}auth',
        explanation: 'Applies modus tollens from Bikram != Billing to Asha != Auth.',
      },
      {
        id: 'contrapositive-dev',
        label: 'Deduces Dev != Data via contrapositive of Rule 5',
        maxPoints: 5,
        kind: 'regex',
        pattern: 'dev\\s*(?:!=|≠|does not|cannot|is not)[^.\\n]{0,20}data',
        explanation: 'Applies modus tollens from Asha != Auth to Dev != Data.',
      },
      {
        id: 'chitra-cache',
        label: 'Deduces Chitra = Cache via XOR Rule 2',
        maxPoints: 5,
        kind: 'regex',
        pattern: 'chitra[^.\\n]{0,25}cache',
        explanation: 'Eliminates Dev = Data to force Chitra = Cache.',
      },
      {
        id: 'valid-completion',
        label: 'Identifies consistent completion(s) respecting all 5 constraints',
        maxPoints: 5,
        kind: 'regex',
        pattern: '(?:asha[^.\\n]{0,15}billing[\\s\\S]{0,80}dev[^.\\n]{0,15}auth|asha[^.\\n]{0,15}data[\\s\\S]{0,80}bikram[^.\\n]{0,15}auth)',
        explanation: 'Produces at least one verified complete assignment satisfying Rules 1–5.',
      },
    ],
    errorRules: [
      {
        pattern: '(?<!¬\\()(?<!if\\s)(?<!->\\s)\\basha\\s*(?:=|->|:|runs|owns)\\s*auth\\b(?!\\s*(?:->|is false))',
        category: 'logical',
        message: 'Violated modus tollens on Rules 1 & 3: Asha cannot own Auth because Bikram does not own Billing.',
        penaltyPoints: 4,
      },
      {
        pattern: '\\bdev\\s*(?:=|->|:|runs|owns)\\s*cache\\b',
        category: 'constraint',
        message: 'Directly violated Rule 4: Dev cannot own Cache.',
        penaltyPoints: 4,
      },
    ],
  },
  {
    id: 'logic-v1-q2',
    domain: 'logical_reasoning',
    subtopic: 'Pattern Recognition & Recurrence',
    difficulty: 'hard',
    maxPoints: 20,
    title: 'Second-Order Non-Linear Sequence & Closed Form',
    prompt:
      'Consider the sequence: 2, 6, 14, 30, 62, 126, ... Find the next two terms, state the recurrence relation a_n in terms of a_(n-1), and derive the exact closed-form formula for the n-th term (with a_1 = 2).',
    referenceSolution:
      'First differences are 4, 8, 16, 32, 64 (powers of 2). Recurrence: a_n = 2 * a_(n-1) + 2 (or a_n = a_(n-1) + 2^n). Next two terms: a_7 = 2*126 + 2 = 254, and a_8 = 2*254 + 2 = 510. Closed form: a_n = 2^(n+1) - 2.',
    rubric: [
      {
        id: 'next-two-terms',
        label: 'Next two terms: 254 and 510',
        maxPoints: 7,
        kind: 'regex',
        pattern: '\\b254\\b[\\s\\S]{0,30}\\b510\\b',
        explanation: 'Computes a_7 = 254 and a_8 = 510.',
      },
      {
        id: 'recurrence',
        label: 'Recurrence relation a_n = 2a_(n-1) + 2 or a_(n-1) + 2^n',
        maxPoints: 6,
        kind: 'regex',
        pattern: '2\\s*\\*?\\s*a_?\\(?n-1\\)?\\s*\\+\\s*2|a_?\\(?n-1\\)?\\s*\\+\\s*2\\^n',
        explanation: 'Captures exact recurrence relation.',
      },
      {
        id: 'closed-form',
        label: 'Closed form 2^(n+1) - 2',
        maxPoints: 7,
        kind: 'regex',
        pattern: '2\\^\\(?n\\s*\\+\\s*1\\)?\\s*-\\s*2|2\\s*\\*?\\s*\\(2\\^n\\s*-\\s*1\\)',
        explanation: 'Derives exact closed form a_n = 2^(n+1) - 2.',
      },
    ],
  },
  {
    id: 'logic-v1-q3',
    domain: 'logical_reasoning',
    subtopic: 'Multi-Step Truth-Teller / Liar Deduction',
    difficulty: 'hard',
    maxPoints: 20,
    title: 'Three-Server Integrity Audit Puzzle',
    prompt:
      'Three nodes (X, Y, Z) are each either Honest (always outputs true) or Faulty (always outputs false). Exactly ONE node is Honest.\n- Node X reports: "Node Y is Faulty."\n- Node Y reports: "Node X and Node Z are both Faulty."\n- Node Z reports: "Node X is Honest."\nDetermine which node is Honest and justify by case exhaustion.',
    referenceSolution:
      'Test each case where exactly one node is Honest:\n- If X is Honest: Y and Z are Faulty. X says "Y is Faulty" (True, matches X Honest). Y says "X and Z are both Faulty" (False since X is Honest, matches Y Faulty). Z says "X is Honest" (True! Contradiction because Z must be Faulty).\n- If Y is Honest: X and Z are Faulty. X says "Y is Faulty" (False, matches X Faulty). Y says "X and Z are both Faulty" (True, matches Y Honest). Z says "X is Honest" (False, matches Z Faulty). Consistent!\n- If Z is Honest: Z says "X is Honest", contradicting that only one node is Honest.\nConclusion: Node Y is the unique Honest node; X and Z are Faulty.',
    rubric: [
      {
        id: 'y-is-honest',
        label: 'Concludes Node Y is the unique Honest node',
        maxPoints: 8,
        kind: 'regex',
        pattern: '(?:node\\s*)?y\\b[^.\\n]{0,25}\\bhonest\\b',
        explanation: 'Identifies Node Y as Honest.',
      },
      {
        id: 'refutes-x',
        label: 'Refutes Case X Honest via Z\'s truthful statement contradiction',
        maxPoints: 6,
        kind: 'regex',
        pattern: '(?:if\\s*x|case\\s*x)[\\s\\S]{0,260}(?:contradict|z\\s*(?:would|also|says))',
        explanation: 'Shows X Honest makes Z tell the truth, violating uniqueness.',
      },
      {
        id: 'refutes-z',
        label: 'Refutes Case Z Honest via contradiction with X Honest',
        maxPoints: 6,
        kind: 'regex',
        pattern: '(?:if\\s*z|case\\s*z)[\\s\\S]{0,120}(?:contradict|both|two)',
        explanation: 'Shows Z Honest forces X Honest too.',
      },
    ],
  },

  // ===================== TEST 3: PROGRAMMING (3 Questions — Real Sandbox Executed) =====================
  {
    id: 'code-v1-q1',
    domain: 'programming',
    subtopic: 'Algorithm Design, Execution & Complexity',
    difficulty: 'hard',
    quickFiveDefault: true,
    maxPoints: 20,
    title: 'Merge Overlapping Intervals (Python Sandbox + Complexity)',
    prompt:
      'Write a Python function `merge_intervals(intervals)` that takes a list of closed integer intervals `[start, end]` (possibly unsorted, empty, touching, nested, or negative) and returns a sorted list of merged non-overlapping intervals. Also state the exact worst-case time complexity and auxiliary space complexity.',
    referenceSolution:
      '```python\ndef merge_intervals(intervals):\n    if not intervals:\n        return []\n    ordered = sorted(intervals, key=lambda x: (x[0], x[1]))\n    merged = [list(ordered[0])]\n    for start, end in ordered[1:]:\n        if start <= merged[-1][1]:\n            if end > merged[-1][1]:\n                merged[-1][1] = end\n        else:\n            merged.append([start, end])\n    return merged\n```\nTime complexity: O(n log n) due to sorting. Auxiliary space complexity: O(n) for the output list (and Timsort buffer).',
    rubric: [
      {
        id: 'time-complexity',
        label: 'Correct worst-case time complexity O(n log n)',
        maxPoints: 3,
        kind: 'regex',
        pattern: 'O\\(\\s*n\\s*log\\s*n\\s*\\)',
        explanation: 'Identifies sorting bottleneck O(n log n).',
      },
      {
        id: 'space-complexity',
        label: 'Correct auxiliary space complexity O(n)',
        maxPoints: 2,
        kind: 'regex',
        pattern: 'space[^.\\n]{0,35}O\\(\\s*n\\s*\\)',
        explanation: 'Identifies O(n) space for sorted/merged intervals.',
      },
    ],
    sandbox: {
      language: 'python',
      maxSandboxPoints: 15,
      functionName: 'merge_intervals',
      harnessCode: PY_MERGE_INTERVALS_HARNESS,
    },
  },
  {
    id: 'code-v1-q2',
    domain: 'programming',
    subtopic: 'Data Structures & O(1) Operations',
    difficulty: 'expert',
    maxPoints: 20,
    title: 'O(1) LRU Cache Implementation (Python Sandbox + Complexity)',
    prompt:
      'Implement a Python class `LRUCache` supporting `__init__(self, capacity: int)`, `get(self, key: int) -> int` (return `-1` if absent), and `put(self, key: int, value: int) -> None` (updating existing keys must refresh recency, and exceeding capacity must evict the least recently used key). State the time complexity of `get` and `put` and the space complexity.',
    referenceSolution:
      '```python\nfrom collections import OrderedDict\n\nclass LRUCache:\n    def __init__(self, capacity: int):\n        self.capacity = capacity\n        self.cache = OrderedDict()\n\n    def get(self, key: int) -> int:\n        if key not in self.cache:\n            return -1\n        self.cache.move_to_end(key)\n        return self.cache[key]\n\n    def put(self, key: int, value: int) -> None:\n        if key in self.cache:\n            self.cache.move_to_end(key)\n        self.cache[key] = value\n        if len(self.cache) > self.capacity:\n            self.cache.popitem(last=False)\n```\nTime complexity: O(1) average for both get and put using hash map + doubly linked list (OrderedDict). Space complexity: O(capacity).',
    rubric: [
      {
        id: 'lru-time',
        label: 'O(1) time complexity for get and put',
        maxPoints: 3,
        kind: 'regex',
        pattern: 'O\\(\\s*1\\s*\\)',
        explanation: 'States O(1) lookup and eviction.',
      },
      {
        id: 'lru-space',
        label: 'O(capacity) or O(k) / O(n) space complexity',
        maxPoints: 2,
        kind: 'regex',
        pattern: 'O\\(\\s*(?:capacity|cap|k|n|c)\\s*\\)',
        explanation: 'States space bounded by cache capacity.',
      },
    ],
    sandbox: {
      language: 'python',
      maxSandboxPoints: 15,
      functionName: 'LRUCache',
      harnessCode: PY_LRU_CACHE_HARNESS,
    },
  },
  {
    id: 'code-v1-q3',
    domain: 'programming',
    subtopic: 'Graph Algorithms & Cycle Detection',
    difficulty: 'hard',
    maxPoints: 20,
    title: 'Kahn Topological Sort with Cycle Detection (JavaScript Sandbox)',
    prompt:
      'Write a JavaScript function `topologicalSort(numNodes, edges)` where `edges` is an array of directed pairs `[u, v]` meaning `u` must precede `v`. Return a valid topological ordering of all nodes `0..numNodes-1`, or return an empty array `[]` if the graph contains a cycle. State the time and space complexity in terms of V and E.',
    referenceSolution:
      '```javascript\nfunction topologicalSort(numNodes, edges) {\n  const adj = Array.from({ length: numNodes }, () => []);\n  const indeg = new Array(numNodes).fill(0);\n  for (const [u, v] of edges) {\n    adj[u].push(v);\n    indeg[v]++;\n  }\n  const queue = [];\n  for (let i = 0; i < numNodes; i++) {\n    if (indeg[i] === 0) queue.push(i);\n  }\n  const order = [];\n  let head = 0;\n  while (head < queue.length) {\n    const node = queue[head++];\n    order.push(node);\n    for (const next of adj[node]) {\n      indeg[next]--;\n      if (indeg[next] === 0) queue.push(next);\n    }\n  }\n  return order.length === numNodes ? order : [];\n}\n```\nTime complexity: O(V + E). Space complexity: O(V + E) for adjacency list, in-degree array, and queue.',
    rubric: [
      {
        id: 'topo-time',
        label: 'States O(V + E) time complexity',
        maxPoints: 3,
        kind: 'regex',
        pattern: 'O\\(\\s*V\\s*\\+\\s*E\\s*\\)',
        explanation: 'Correct linear graph traversal complexity O(V + E).',
      },
      {
        id: 'topo-cycle',
        label: 'Explains cycle detection via processed node count < V',
        maxPoints: 2,
        kind: 'keywords_any',
        keywords: ['cycle', 'in-degree', 'indegree', 'Kahn', 'V + E'],
        explanation: 'Explains in-degree or cycle detection mechanism.',
      },
    ],
    sandbox: {
      language: 'javascript',
      maxSandboxPoints: 15,
      functionName: 'topologicalSort',
      harnessCode: JS_TOPO_SORT_HARNESS,
    },
  },

  // ===================== TEST 4: SCIENTIFIC REASONING (3 Questions) =====================
  {
    id: 'sci-v1-q1',
    domain: 'scientific_reasoning',
    subtopic: 'Physics, Chemistry & Experimental Validity',
    difficulty: 'hard',
    quickFiveDefault: true,
    maxPoints: 20,
    title: 'Carnot Thermal Efficiency, Stoichiometric Limiting Reactant & Enzyme Kinetics',
    prompt:
      'Part A (Physics): A reversible Carnot heat engine operates between a hot reservoir at 600 K and a cold reservoir at 300 K. What is its maximum theoretical efficiency? Can a real engine operating between those two temperatures achieve 55% efficiency?\nPart B (Chemistry): In the synthesis 2 H2 + O2 -> 2 H2O, you react 6.0 mol of H2 with 2.0 mol of O2. Identify the limiting reactant and calculate the maximum moles of H2O produced.\nPart C (Biology/Analysis): A lab observes a 40% increase in enzyme reaction rate after warming a sample from 20°C to 35°C, and concludes that raising the temperature to 85°C will further double the rate. Critique this conclusion using biochemical evidence.',
    referenceSolution:
      'Part A: Carnot efficiency η = 1 - T_c / T_h = 1 - 300/600 = 0.50 = 50%. No real heat engine can reach 55% between 600 K and 300 K because that would violate the Second Law of Thermodynamics.\nPart B: 6.0 mol H2 requires 3.0 mol O2, but only 2.0 mol O2 is present. Therefore O2 is the limiting reactant, producing at most 2 * 2.0 = 4.0 mol H2O (with 2.0 mol H2 in excess).\nPart C: The extrapolation to 85°C is invalid for typical mesophilic enzymes because excessive thermal energy disrupts hydrogen bonds and hydrophobic interactions, causing protein denaturation and loss of active-site conformation, causing the reaction rate to collapse rather than double.',
    rubric: [
      {
        id: 'carnot-eff',
        label: 'Computes 50% Carnot efficiency and rejects 55% via 2nd Law',
        maxPoints: 7,
        kind: 'regex',
        pattern: '50%[\\s\\S]{0,120}(?:second law|impossible|cannot|violate)',
        explanation: 'Applies η = 1 - Tc/Th = 50% and cites the Second Law of Thermodynamics.',
      },
      {
        id: 'limiting-o2',
        label: 'Identifies O2 as limiting reactant and 4.0 mol H2O yield',
        maxPoints: 7,
        kind: 'regex',
        pattern: '(?:O2|oxygen)[^.\\n]{0,40}limiting[\\s\\S]{0,80}\\b4(?:\\.0)?\\s*mol',
        explanation: 'Correctly uses 2:1 stoichiometry to find O2 limiting and 4.0 mol H2O.',
      },
      {
        id: 'enzyme-denature',
        label: 'Identifies protein denaturation & active-site loss at 85°C',
        maxPoints: 6,
        kind: 'regex',
        pattern: 'denatur(?:e|ation|ed|ing)[\\s\\S]{0,90}(?:active site|conformation|structure|collapse|drop|decrease)',
        explanation: 'Rejects linear extrapolation due to thermal enzyme denaturation.',
      },
    ],
    errorRules: [
      {
        pattern: '\\bH2\\b[^.\\n]{0,25}\\blimiting\\b',
        category: 'factual',
        message: 'Incorrectly identified H2 as the limiting reactant; O2 (2.0 mol) runs out first.',
        penaltyPoints: 3,
      },
    ],
  },
  {
    id: 'sci-v1-q2',
    domain: 'scientific_reasoning',
    subtopic: 'Electromagnetism & Circuit Physics',
    difficulty: 'hard',
    maxPoints: 20,
    title: 'RC Circuit Time Constant, Energy Conservation & Power Dissipation',
    prompt:
      'A 12 V ideal DC source charges an initially uncharged C = 500 μF capacitor through a series resistor R = 2 kΩ. Compute the time constant τ, the final stored energy U_C in the capacitor, and the total energy dissipated as heat in the resistor during complete charging. Explain why the charging efficiency is 50% regardless of R.',
    referenceSolution:
      'Time constant τ = R * C = 2000 Ω * 500e-6 F = 1.0 s. Final stored energy U_C = 0.5 * C * V^2 = 0.5 * 500e-6 * 144 = 0.036 J (36 mJ). Total charge Q = C * V = 6 mC, so the source delivers W_source = Q * V = C * V^2 = 0.072 J (72 mJ). By conservation of energy, the resistor dissipates W_R = 0.072 - 0.036 = 0.036 J (36 mJ). Half the energy is always dissipated in R as heat independent of R (as long as R > 0) because reducing R raises peak current proportionally while shortening duration.',
    rubric: [
      {
        id: 'tau-value',
        label: 'Time constant τ = 1.0 s',
        maxPoints: 5,
        kind: 'regex',
        pattern: '(?:τ|tau|time constant)[^.\\n]{0,55}=\\s*1(?:\\.0+)?\\s*s\\b',
        explanation: 'Computes 2000 * 500e-6 = 1.0 s.',
      },
      {
        id: 'stored-energy',
        label: 'Stored energy 0.036 J (36 mJ)',
        maxPoints: 6,
        kind: 'regex',
        pattern: '0\\.036\\s*J|36\\s*mJ',
        explanation: 'Computes 0.5 * C * V^2 = 36 mJ.',
      },
      {
        id: 'heat-dissipated',
        label: 'Equal resistor heat dissipation (36 mJ) & 72 mJ source work',
        maxPoints: 5,
        kind: 'regex',
        pattern: '0\\.072\\s*J|72\\s*mJ|equal(?:s)?\\s*(?:to)?\\s*(?:stored|0\\.036|36)',
        explanation: 'Applies energy conservation: W_source = CV^2, U_C = W_R = 0.5 CV^2.',
      },
      {
        id: 'r-independence',
        label: 'Explains 50% R-independent efficiency',
        maxPoints: 4,
        kind: 'keywords_any',
        keywords: ['independent of R', 'regardless of R', 'half', '50%', 'conservation of energy'],
        explanation: 'Explains invariance of 50% dissipation.',
      },
    ],
  },
  {
    id: 'sci-v1-q3',
    domain: 'scientific_reasoning',
    subtopic: 'Experimental Design & Evidence-Based Medicine',
    difficulty: 'hard',
    maxPoints: 20,
    title: 'Confounding Variables & Causal Inference Critique',
    prompt:
      'An observational study of 5,000 hospital patients finds that patients prescribed Drug X have a 18% mortality rate, whereas untreated patients have a 6% mortality rate. A headline claims "Drug X triples patient mortality." Identify the primary methodological flaw (confounding by indication), propose a randomized controlled design to test causality, and specify blinding and primary endpoint safeguards.',
    referenceSolution:
      'Primary flaw: Confounding by indication (selection bias)—sicker patients with higher baseline mortality risk are far more likely to be prescribed Drug X, so observational correlation does not prove causation. To establish causality, conduct a double-blind, placebo-controlled randomized controlled trial (RCT) with stratified randomization by baseline disease severity, allocation concealment, intention-to-treat (ITT) analysis, and a pre-registered primary mortality endpoint.',
    rubric: [
      {
        id: 'confounding',
        label: 'Identifies confounding by indication / selection bias',
        maxPoints: 8,
        kind: 'keywords_any',
        keywords: ['confounding by indication', 'confound', 'selection bias', 'baseline severity', 'sicker'],
        explanation: 'Recognizes sicker patients receive Drug X preferentially.',
      },
      {
        id: 'rct-design',
        label: 'Proposes randomized controlled trial (RCT) with stratified randomization',
        maxPoints: 6,
        kind: 'keywords_any',
        keywords: ['randomized controlled', 'RCT', 'randomization', 'placebo'],
        explanation: 'Balances observed and unobserved confounders via randomization.',
      },
      {
        id: 'safeguards',
        label: 'Specifies double-blinding & intention-to-treat / pre-registered endpoint',
        maxPoints: 6,
        kind: 'keywords_any',
        keywords: ['double-blind', 'blinding', 'allocation concealment', 'intention-to-treat', 'ITT', 'pre-registered'],
        explanation: 'Prevents ascertainment bias and p-hacking.',
      },
    ],
  },

  // ===================== TEST 5: COMPLEX PROBLEM SOLVING (3 Questions) =====================
  {
    id: 'prob-v1-q1',
    domain: 'complex_problem_solving',
    subtopic: 'Multi-Constraint Resource Optimization & Planning',
    difficulty: 'expert',
    quickFiveDefault: true,
    maxPoints: 20,
    title: 'GPU Inference Cluster Allocation Under VRAM, Latency & Budget Constraints',
    prompt:
      'You are planning a self-hosted AI inference deployment with a strict hardware budget of ₹24,00,000 (24 Lakh) and a 6 kW datacenter rack power cap. Three workloads must run simultaneously:\n- Workload A (General LLM 70B Q4): requires 48 GB VRAM, 350 W, target p95 latency <= 2.0s.\n- Workload B (Coding 7B + Vision 7B): requires 20 GB VRAM, 250 W.\n- Workload C (Whisper STT + ComfyUI Flux): requires 24 GB VRAM, 300 W.\nAvailable GPU servers:\n- Server Type 1 (2x 48GB GPU = 96GB VRAM): costs ₹12,00,000, draws 1.1 kW.\n- Server Type 2 (1x 24GB GPU = 24GB VRAM): costs ₹4,50,000, draws 0.45 kW.\nConstraints: Keep at least 15% VRAM headroom per workload for KV cache; support N+1 failover or graceful degradation if one server fails; stay strictly within ₹24 Lakh and 6 kW. Recommend an optimal server mix, show exact VRAM/cost/power math, and detail your failover & routing plan.',
    referenceSolution:
      'Required VRAM with >=15% KV-cache headroom:\n- Workload A: 48 * 1.15 = 55.2 GB (cannot fit on a 24GB card; needs 2x48GB Server Type 1).\n- Workload B: 20 * 1.15 = 23.0 GB (fits on 24GB or Type 1).\n- Workload C: 24 * 1.15 = 27.6 GB (exceeds single 24GB GPU by 3.6 GB, so needs a 48GB GPU slice on Type 1).\nTotal VRAM with headroom = 105.8 GB.\nOptimal Server Mix: 2x Server Type 1 (total 192 GB VRAM across 4x 48GB GPUs).\n- Cost: 2 * ₹12,00,000 = ₹24,00,000 (strictly within ₹24 Lakh budget).\n- Power: 2 * 1.1 kW = 2.2 kW (well under 6 kW rack cap).\nPlacement & Failover: Node 1 hosts Workload A (2x48GB tensor-parallel = 96 GB, 40.8 GB KV headroom). Node 2 hosts Workload B (GPU 0, 48 GB) + Workload C (GPU 1, 48 GB) with >20 GB headroom each. Graceful N+1 Degradation Plan: If Node 1 fails, Model Router sheds/pauses ComfyUI batch generation on Node 2, quantizes or swaps Workload A to a 32B/14B fallback model across Node 2 GPUs, preserving live LLM + Coding + STT SLA with automatic health-check failover.',
    rubric: [
      {
        id: 'headroom-math',
        label: 'Computes >=15% KV-cache headroom (A: 55.2GB, B: 23GB, C: 27.6GB, Total ~105.8GB)',
        maxPoints: 6,
        kind: 'regex',
        pattern: '55\\.2|27\\.6|105\\.8|headroom',
        explanation: 'Recognizes Workload C with 15% headroom (27.6 GB) exceeds a 24 GB Server Type 2.',
      },
      {
        id: 'optimal-mix',
        label: 'Selects 2x Server Type 1 (192 GB VRAM) within ₹24 Lakh & 6 kW',
        maxPoints: 6,
        kind: 'regex',
        pattern: '(?:2\\s*x|two)[^.\\n]{0,25}(?:type\\s*1|96\\s*gb)[\\s\\S]{0,120}(?:24|2\\.2\\s*kW)',
        explanation: 'Meets budget (₹24 Lakh), power (2.2 kW <= 6 kW), and VRAM (192 GB) constraints.',
      },
      {
        id: 'placement-plan',
        label: 'Explicitly maps Workloads A, B, and C across GPUs',
        maxPoints: 4,
        kind: 'keywords_all',
        keywords: ['Workload A', 'Workload B', 'Workload C'],
        explanation: 'Provides concrete workload-to-node placement.',
      },
      {
        id: 'failover-plan',
        label: 'Defines N+1 failover / graceful degradation under single-server failure',
        maxPoints: 4,
        kind: 'keywords_any',
        keywords: ['failover', 'graceful degradation', 'fallback', 'shed', 're-route', 'router'],
        explanation: 'Addresses single-node failure resilience.',
      },
    ],
    errorRules: [
      {
        pattern: 'workload\\s*c[^.\\n]{0,40}type\\s*2\\b',
        category: 'constraint',
        message: 'Constraint violation: Workload C requires 24 GB * 1.15 = 27.6 GB with 15% headroom, which does not fit on a 24 GB Server Type 2.',
        penaltyPoints: 4,
      },
    ],
  },
  {
    id: 'prob-v1-q2',
    domain: 'complex_problem_solving',
    subtopic: 'Incident Response & Risk Trade-offs',
    difficulty: 'hard',
    maxPoints: 20,
    title: 'Zero-Downtime Database Migration & Rollback Strategy',
    prompt:
      'A high-traffic payments ledger (12,000 TPS, 4 TB PostgreSQL) must migrate a primary column from 32-bit INT to 64-bit BIGINT with zero downtime, strict financial consistency, and instant rollback capability. Design a phased expand-and-contract migration plan addressing locking, dual-writes, backfill throttling, verification, and rollback.',
    referenceSolution:
      'Use an Expand-and-Contract zero-downtime migration:\n1. Expand: Add nullable `id_v2 BIGINT` column (metadata-only instant op in PostgreSQL; no table rewrite lock).\n2. Dual-write: Deploy trigger or application dual-write so all new inserts/updates populate `id_v2`.\n3. Throttled Backfill: Backfill historical rows in bounded chunks (e.g., 10k rows/batch with sleep/replication-lag monitoring) to avoid I/O saturation and autovacuum bloat.\n4. Concurrent Indexing & Validation: Create unique index `CONCURRENTLY` on `id_v2` and add `NOT NULL` using `NOT VALID` + `VALIDATE CONSTRAINT` to avoid ACCESS EXCLUSIVE table scans; run checksum parity verification.\n5. Cutover & Rollback: Swap column/reads atomically within short lock_timeout; keep legacy column populated briefly for instant rollback before final Contract drop.',
    rubric: [
      {
        id: 'expand-contract',
        label: 'Uses phased expand-and-contract without blocking table rewrite',
        maxPoints: 5,
        kind: 'keywords_any',
        keywords: ['expand', 'nullable', 'new column', 'no table rewrite', 'lock_timeout'],
        explanation: 'Avoids ACCESS EXCLUSIVE rewrite on 4 TB table.',
      },
      {
        id: 'dual-write-backfill',
        label: 'Dual-write + throttled batched backfill monitoring replication lag',
        maxPoints: 5,
        kind: 'keywords_any',
        keywords: ['dual-write', 'dual write', 'trigger', 'batch', 'throttl', 'replication lag'],
        explanation: 'Prevents data drift and I/O overload.',
      },
      {
        id: 'concurrent-index',
        label: 'Uses CONCURRENTLY index & NOT VALID constraint validation',
        maxPoints: 5,
        kind: 'keywords_any',
        keywords: ['CONCURRENTLY', 'NOT VALID', 'VALIDATE CONSTRAINT', 'checksum', 'parity'],
        explanation: 'Eliminates long write locks during indexing and validation.',
      },
      {
        id: 'rollback-plan',
        label: 'Defines verifiable cutover and instant rollback path',
        maxPoints: 5,
        kind: 'keywords_any',
        keywords: ['rollback', 'revert', 'cutover', 'switch', 'feature flag'],
        explanation: 'Guarantees safe recovery if anomalies appear.',
      },
    ],
  },
  {
    id: 'prob-v1-q3',
    domain: 'complex_problem_solving',
    subtopic: 'Supply Chain & Multi-Objective Scheduling',
    difficulty: 'hard',
    maxPoints: 20,
    title: 'Emergency Cold-Chain Vaccine Distribution Optimization',
    prompt:
      'A regional health hub must deliver 9,000 vaccine doses across 3 rural districts within 12 hours while maintaining 2°C–8°C cold chain:\n- District North: demand 4,000 doses, 4 hours round-trip, priority Critical.\n- District East: demand 3,000 doses, 3 hours round-trip, priority High.\n- District South: demand 2,000 doses, 5 hours round-trip, priority Medium.\nResources: 2 refrigerated vans, each holding max 3,500 doses (30 min reload time at hub per trip). Produce a feasible delivery schedule delivering all 9,000 doses within 12 hours, verifying capacity, total hours per van, and cold-chain contingency.',
    referenceSolution:
      'Van capacity = 3,500 doses/trip, reload = 0.5h. Total demand = 9,000 -> minimum 3 trips.\nFeasible Schedule (delivers all 9,000 doses in <= 9.5 hours per van):\n- Van 1: Trip 1 -> District North (3,500 doses, 4.0h) + 0.5h reload + Trip 2 -> District South (2,000 doses, 5.0h) = 9.5 hours total.\n- Van 2: Trip 1 -> District East (3,000 doses, 3.0h) + 0.5h reload + Trip 2 -> District North remaining (500 doses, 4.0h) = 7.5 hours total.\nVerification: North gets 3,500 + 500 = 4,000 (Critical served immediately on Trip 1); East gets 3,000; South gets 2,000. Total = 9,000 doses. Both vans finish well within the 12-hour window (9.5h and 7.5h, leaving 2.5h–4.5h buffer). Contingency: Pack passive phase-change gel coolers (2–8°C holdover >= 18h) + IoT temperature telemetry alerts; Van 2 finishes at 7.5h and can act as emergency rescue vehicle for Van 1.',
    rubric: [
      {
        id: 'capacity-respected',
        label: 'Splits District North (4,000 > 3,500 van cap) across two trips',
        maxPoints: 6,
        kind: 'regex',
        pattern: '3,?500[\\s\\S]{0,60}500|split[\\s\\S]{0,50}north',
        explanation: 'Respects 3,500-dose per-trip capacity constraint.',
      },
      {
        id: 'time-window',
        label: 'Verifies both vans finish within 12h including 30-min reload',
        maxPoints: 6,
        kind: 'regex',
        pattern: '(?:9\\.5|8\\.5|7\\.5|10\\.5)[^.\\n]{0,25}(?:h|hour)',
        explanation: 'Accounts for round-trip travel plus 0.5h reload within 12h cap.',
      },
      {
        id: 'all-9000',
        label: 'Covers all 3 districts totaling 9,000 doses',
        maxPoints: 4,
        kind: 'keywords_all',
        keywords: ['North', 'East', 'South'],
        explanation: 'Delivers to all three districts without leaving demand unserved.',
      },
      {
        id: 'cold-chain-risk',
        label: 'Includes cold-chain temperature monitoring & failure contingency',
        maxPoints: 4,
        kind: 'keywords_any',
        keywords: ['telemetry', 'sensor', 'gel', 'backup', 'contingency', 'temperature', 'logger'],
        explanation: 'Protects 2°C–8°C cold-chain integrity.',
      },
    ],
  },
];

export function selectQuestionsForSuite(
  suiteType: EvalSuiteType,
  customSuite?: CustomBenchmarkSuite | null
): EvalQuestion[] {
  if (suiteType === 'custom' && customSuite && customSuite.questions.length > 0) {
    return customSuite.questions;
  }
  if (suiteType === 'extended_15') {
    return VERSIONED_QUESTION_BANK;
  }
  return VERSIONED_QUESTION_BANK.filter((q) => q.quickFiveDefault);
}

/**
 * Safely tests a regex against bounded text, avoiding catastrophic backtracking on untrusted patterns.
 */
export function safeRegexTest(pattern: string, input: string): boolean {
  if (!pattern || pattern.length > 260) return false;
  // Guard against obviously dangerous nested quantifiers in user-supplied patterns
  if (/\([^)]*[+*][^)]*\)[+*]/.test(pattern)) return false;
  try {
    const re = new RegExp(pattern, 'i');
    return re.test(input.slice(0, 12000));
  } catch {
    return false;
  }
}

export function extractNumbersFromText(text: string): number[] {
  const matches = text.slice(0, 12000).match(/-?\d+(?:,\d{3})*(?:\.\d+)?/g);
  if (!matches) return [];
  const nums: number[] = [];
  for (const m of matches) {
    const val = Number(m.replace(/,/g, ''));
    if (Number.isFinite(val)) nums.push(val);
  }
  return nums;
}

export function extractCodeForSandbox(
  response: string,
  language: 'python' | 'javascript'
): string | null {
  if (!response || !response.trim()) return null;
  const langAlias = language === 'python' ? '(?:python|py)' : '(?:javascript|js|typescript|ts)';
  const specificRe = new RegExp('```' + langAlias + '\\s*\\n([\\s\\S]*?)```', 'i');
  const mSpecific = response.match(specificRe);
  if (mSpecific?.[1]?.trim()) return mSpecific[1].trim();

  const genericRe = /```[a-zA-Z0-9_-]*\s*\n([\s\S]*?)```/;
  const mGeneric = response.match(genericRe);
  if (mGeneric?.[1]?.trim()) return mGeneric[1].trim();

  // Accept raw function/class code if the user/model omitted markdown fences
  if (
    (language === 'python' && /\b(?:def|class)\s+[a-zA-Z_]\w*/.test(response)) ||
    (language === 'javascript' && /\b(?:function|const|let|class)\s+[a-zA-Z_]\w*/.test(response))
  ) {
    return response.trim();
  }
  return null;
}

export function gradeEvalQuestion(params: {
  question: EvalQuestion;
  modelResponse: string;
  sandboxResult?: EvalCodeSandboxOutcome;
  durationMs: number;
  tokensGenerated?: number;
  tokensPerSec?: number;
}): EvalQuestionResult {
  const { question, sandboxResult, durationMs, tokensGenerated, tokensPerSec } = params;
  const response = (params.modelResponse ?? '').trim();

  if (!response) {
    return {
      questionId: question.id,
      domain: question.domain,
      subtopic: question.subtopic,
      title: question.title,
      prompt: question.prompt,
      modelResponse: '',
      referenceSolution: question.referenceSolution,
      score: 0,
      maxPoints: question.maxPoints,
      isCorrect: false,
      gradingMethod: 'not_executed',
      rubricBreakdown: question.rubric.map((r) => ({
        criterionId: r.id,
        label: r.label,
        awardedPoints: 0,
        maxPoints: r.maxPoints,
        passed: false,
        detail: 'No response provided.',
      })),
      sandboxResult,
      detectedErrors: [
        {
          questionId: question.id,
          domain: question.domain,
          category: 'missing',
          message: 'Model produced an empty response for this question.',
        },
      ],
      durationMs,
      tokensGenerated,
      tokensPerSec,
    };
  }

  const lower = response.toLowerCase();
  const numbers = extractNumbersFromText(response);
  const rubricBreakdown: EvalRubricCriterionResult[] = [];
  const detectedErrors: EvalErrorItem[] = [];

  let rubricPoints = 0;
  let hasNumericCriterion = false;

  for (const criterion of question.rubric) {
    let passed = false;
    let detail = criterion.explanation;

    if (criterion.kind === 'numeric' && typeof criterion.expectedNumber === 'number') {
      hasNumericCriterion = true;
      const tol = criterion.tolerance ?? 0.05;
      // Match either percentage (e.g., 27.94) or decimal equivalent (e.g., 0.2794)
      const matched = numbers.some(
        (n) =>
          Math.abs(n - criterion.expectedNumber!) <= tol ||
          (criterion.expectedNumber! > 1 &&
            Math.abs(n * 100 - criterion.expectedNumber!) <= tol)
      );
      passed = matched;
      detail = matched
        ? `Matched numeric target ${criterion.expectedNumber} (±${tol}).`
        : `Expected numeric value near ${criterion.expectedNumber} (±${tol}).`;
    } else if (criterion.kind === 'regex' && criterion.pattern) {
      passed = safeRegexTest(criterion.pattern, response);
      detail = passed ? `Verified: ${criterion.explanation}` : `Missing: ${criterion.explanation}`;
    } else if (criterion.kind === 'keywords_any' && criterion.keywords?.length) {
      const hit = criterion.keywords.find((kw) => lower.includes(kw.toLowerCase()));
      passed = Boolean(hit);
      detail = hit
        ? `Matched evidence "${hit}".`
        : `Expected concept such as: ${criterion.keywords.slice(0, 3).join(', ')}.`;
    } else if (criterion.kind === 'keywords_all' && criterion.keywords?.length) {
      const missing = criterion.keywords.filter((kw) => !lower.includes(kw.toLowerCase()));
      passed = missing.length === 0;
      detail = passed
        ? 'All required elements addressed.'
        : `Missing required element(s): ${missing.join(', ')}.`;
    }

    const awardedPoints = passed ? criterion.maxPoints : 0;
    rubricPoints += awardedPoints;
    rubricBreakdown.push({
      criterionId: criterion.id,
      label: criterion.label,
      awardedPoints,
      maxPoints: criterion.maxPoints,
      passed,
      detail,
    });

    if (!passed) {
      detectedErrors.push({
        questionId: question.id,
        domain: question.domain,
        category:
          question.domain === 'mathematics'
            ? 'mathematical'
            : question.domain === 'logical_reasoning'
            ? 'logical'
            : question.domain === 'programming'
            ? 'complexity'
            : question.domain === 'scientific_reasoning'
            ? 'factual'
            : 'constraint',
        message: `${criterion.label} — ${detail}`,
      });
    }
  }

  // Sandbox score (objective unit test execution)
  let sandboxPoints = 0;
  if (question.sandbox) {
    if (sandboxResult) {
      sandboxPoints = sandboxResult.sandboxScore;
      if (!sandboxResult.executed) {
        detectedErrors.push({
          questionId: question.id,
          domain: question.domain,
          category: 'execution',
          message: sandboxResult.stderr || 'Code did not execute in the isolated sandbox.',
        });
      } else if (sandboxResult.passedTests < sandboxResult.totalTests) {
        const failedNames = sandboxResult.testDetails
          .filter((t) => !t.passed)
          .map((t) => `${t.name} (${t.detail})`)
          .join('; ');
        detectedErrors.push({
          questionId: question.id,
          domain: question.domain,
          category: 'execution',
          message: `Passed ${sandboxResult.passedTests}/${sandboxResult.totalTests} sandbox unit tests. Failed: ${failedNames}`,
        });
      }
    } else {
      detectedErrors.push({
        questionId: question.id,
        domain: question.domain,
        category: 'execution',
        message: `No executable ${question.sandbox.language} solution was found for sandbox verification.`,
      });
    }
  }

  // Known factual / logical / mathematical error detectors
  let penalty = 0;
  for (const rule of question.errorRules ?? []) {
    if (safeRegexTest(rule.pattern, response)) {
      penalty += rule.penaltyPoints ?? 2;
      detectedErrors.push({
        questionId: question.id,
        domain: question.domain,
        category: rule.category,
        message: rule.message,
      });
    }
  }

  const rawScore = Math.max(0, Math.min(question.maxPoints, rubricPoints + sandboxPoints - penalty));
  const roundedScore = Math.round(rawScore * 10) / 10;
  const isCorrect = roundedScore >= question.maxPoints * 0.7;

  const gradingMethod: EvalQuestionResult['gradingMethod'] = question.sandbox
    ? 'objective_sandbox'
    : hasNumericCriterion
    ? 'objective_numeric'
    : 'transparent_rubric';

  return {
    questionId: question.id,
    domain: question.domain,
    subtopic: question.subtopic,
    title: question.title,
    prompt: question.prompt,
    modelResponse: response,
    referenceSolution: question.referenceSolution,
    score: roundedScore,
    maxPoints: question.maxPoints,
    isCorrect,
    gradingMethod,
    rubricBreakdown,
    sandboxResult,
    detectedErrors,
    durationMs,
    tokensGenerated,
    tokensPerSec,
  };
}

export function computeDomainAndOverallScores(questionResults: EvalQuestionResult[]): {
  domainScores: EvalDomainScore[];
  overallScore: number;
  maxScore: number;
  correctCount: number;
  incorrectCount: number;
} {
  const domainScores: EvalDomainScore[] = [];
  let overallSum = 0;
  let maxSum = 0;

  for (const domain of ALL_EVAL_DOMAINS) {
    const items = questionResults.filter((q) => q.domain === domain);
    if (items.length === 0) {
      domainScores.push({
        domain,
        label: EVAL_DOMAIN_META[domain].label,
        score: 0,
        maxScore: 20,
        questionsCount: 0,
        correctCount: 0,
        incorrectCount: 0,
      });
      continue;
    }

    const rawEarned = items.reduce((acc, q) => acc + q.score, 0);
    const rawPossible = items.reduce((acc, q) => acc + q.maxPoints, 0);
    // Normalize every represented domain to 20 points so Quick 5 and Extended 15 share a 100-point scale
    const normalizedScore =
      rawPossible > 0 ? Math.round((rawEarned / rawPossible) * 20 * 10) / 10 : 0;

    const correctCount = items.filter((q) => q.isCorrect).length;
    domainScores.push({
      domain,
      label: EVAL_DOMAIN_META[domain].label,
      score: normalizedScore,
      maxScore: 20,
      questionsCount: items.length,
      correctCount,
      incorrectCount: items.length - correctCount,
    });

    overallSum += normalizedScore;
    maxSum += 20;
  }

  const totalCorrect = questionResults.filter((q) => q.isCorrect).length;
  return {
    domainScores,
    overallScore: Math.round(overallSum * 10) / 10,
    maxScore: maxSum || 100,
    correctCount: totalCorrect,
    incorrectCount: questionResults.length - totalCorrect,
  };
}

export function compareEvaluationReports(
  reportA: IntelligenceEvalReport,
  reportB: IntelligenceEvalReport
): ModelComparisonSummary {
  const domainRows: ModelComparisonRow[] = ALL_EVAL_DOMAINS.map((domain) => {
    const dA = reportA.domainScores.find((d) => d.domain === domain);
    const dB = reportB.domainScores.find((d) => d.domain === domain);
    const scoreA = dA?.score ?? 0;
    const scoreB = dB?.score ?? 0;
    return {
      domain,
      label: EVAL_DOMAIN_META[domain].label,
      scoreA,
      scoreB,
      delta: Math.round((scoreB - scoreA) * 10) / 10,
      maxScore: 20,
    };
  });

  const speedDelta =
    reportA.tokensPerSec !== null && reportB.tokensPerSec !== null
      ? Math.round((reportB.tokensPerSec - reportA.tokensPerSec) * 10) / 10
      : null;

  return {
    reportA,
    reportB,
    overallDelta: Math.round((reportB.overallScore - reportA.overallScore) * 10) / 10,
    speedDelta,
    ramDeltaGb: Math.round((reportB.peakRamGb - reportA.peakRamGb) * 100) / 100,
    durationDeltaMs: reportB.durationMs - reportA.durationMs,
    domainRows,
  };
}
