// 生き物の「なかま」（地図の点の色・一覧の見出し・絞り込みのボタンに共通で使う）
// 記録の多い綱を 10 に分け、それ以外（記録の少ない綱・分類が不明なもの）は「その他」にまとめる。
// 色を変えるときはここだけを書き換える。icon は docs/icons/ の画像ファイル名（拡張子なし）。

export const OTHER = "other";

export const KINDS = [
  { key: "Insecta", label: "昆虫", color: "#E0703A", icon: "insecta" },
  { key: "Magnoliopsida", label: "双子葉植物", color: "#3E8A4F", icon: "magnoliopsida" },
  { key: "Aves", label: "鳥", color: "#3D6FB6", icon: "aves" },
  { key: "Liliopsida", label: "単子葉植物", color: "#D9A520", icon: "liliopsida" },
  { key: "Polypodiopsida", label: "シダ", color: "#2E9E92", icon: "polypodiopsida" },
  { key: "Mammalia", label: "哺乳類", color: "#8B5A3C", icon: "mammalia" },
  { key: "Gastropoda", label: "巻貝", color: "#D96C9A", icon: "gastropoda" },
  { key: "Arachnida", label: "クモ", color: "#7A4FA0" },
  { key: "Agaricomycetes", label: "キノコ", color: "#B0472F" },
  { key: "Amphibia", label: "両生類", color: "#C23B6B" },
  { key: OTHER, label: "その他", color: "#8A8A8A" },
];

const BY_KEY = new Map(KINDS.map((k) => [k.key, k]));
export const KIND_KEYS = KINDS.map((k) => k.key);

/** 観測（properties）のなかまのキー。表にない綱と分類なしは "other" */
export function kindKey(props) {
  const c = props?.class_scientific;
  return c && c !== OTHER && BY_KEY.has(c) ? c : OTHER;
}

export function kindOf(key) {
  return BY_KEY.get(key) ?? BY_KEY.get(OTHER);
}

/** 品質グレード（iNaturalist の区分。表記は iNaturalist の日本語版に合わせる） */
export const GRADES = [
  { key: "research", label: "研究用" },
  { key: "needs_id", label: "要同定" },
  { key: "casual", label: "カジュアル" },
];

export function gradeLabel(key) {
  return GRADES.find((g) => g.key === key)?.label ?? "不明";
}
