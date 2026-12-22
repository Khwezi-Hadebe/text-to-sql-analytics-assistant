/**
 * Where the loan data comes from. It is Lending Club's public "accepted loans 2007 to
 * 2018Q4" file (the same file as Kaggle's wordsforthewise/lending-club), served from a
 * public Hugging Face mirror so no Kaggle login is needed. Same source and checksum as my
 * project 4.
 */
export const DATASET = {
  fileName: "accepted_2007_to_2018Q4.csv",
  url: "https://huggingface.co/datasets/codesignal/lending-club-loan-accepted/resolve/main/accepted_2007_to_2018Q4.csv",
  sha256: "3eae03c28fd9d2e8a076ebeb73507e8d4d0f44d90500decdb0936e0933d1f36a",
} as const;

/** The CSV columns sql/warehouse/030_fact_loan.sql reads. Others are loaded but unused. */
export const REQUIRED_COLUMNS = [
  "id",
  "loan_amnt",
  "funded_amnt",
  "term",
  "int_rate",
  "installment",
  "grade",
  "sub_grade",
  "emp_length",
  "home_ownership",
  "annual_inc",
  "verification_status",
  "issue_d",
  "loan_status",
  "purpose",
  "addr_state",
  "dti",
  "fico_range_low",
  "fico_range_high",
  "total_pymnt",
  "total_rec_prncp",
  "total_rec_int",
  "recoveries",
  "last_pymnt_d",
] as const;
