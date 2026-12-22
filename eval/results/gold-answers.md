# Gold query check

44 of 44 gold queries passed the SQL guard and ran on the full warehouse.
These are the reference answers the model's results are compared against.

| Id | Question | Gold answer |
| --- | --- | --- |
| q01 | How many loans are in the portfolio? | 2260668 |
| q02 | What is the total amount funded across all loans? | 34004208600 |
| q03 | What is the average interest rate across all loans? | 13.09 |
| q04 | How many loans were issued in 2015? | 421095 |
| q05 | How many loans have a 60-month term? | 650914 |
| q06 | How many distinct states does the lender have borrowers in? | 51 |
| q07 | How many loans were issued each year? | 2007, 603; 2008, 2393; 2009, 5281; 2010, 12537; 2011, 21721; 2012, 53367 … (12 rows) |
| q08 | What is the average funded amount by grade? | A, 14598; B, 14168.42; C, 15035.02; D, 15708.11; E, 17438.84; F, 19102.4 … (7 rows) |
| q09 | What is the average interest rate for each sub-grade within grade A? | A1, 5.6; A2, 6.55; A3, 7.09; A4, 7.56; A5, 8.2 |
| q10 | How many loans are there for each loan purpose? | debt_consolidation, 1277877; credit_card, 516971; home_improvement, 150457; other, 139440; major_purchase, 50445; medical, 27488 … (14 rows) |
| q11 | What percentage of loans have a 60-month term? | 28.79 |
| q12 | Compare the average interest rate of 36-month and 60-month loans. | 36, 11.95; 60, 15.92 |
| q13 | What was the average FICO score of loans issued in 2018? | 708.4 |
| q14 | What is the median annual income of borrowers? | 65000 |
| q15 | What is the overall default rate? | 19.98 |
| q16 | What is the default rate by grade? | A, 6.04; B, 13.4; C, 22.44; D, 30.38; E, 38.43; F, 45.15 … (7 rows) |
| q17 | What is the default rate for each loan term? | 36, 16.02; 60, 32.45 |
| q18 | What is the default rate by vintage year? | 2007, 26.2; 2008, 20.73; 2009, 13.69; 2010, 14.01; 2011, 15.18; 2012, 16.2 … (12 rows) |
| q19 | What is the loss rate by grade? | A, 3.17; B, 7.84; C, 14.58; D, 21.01; E, 27.48; F, 33.76 … (7 rows) |
| q20 | What is the total principal lost to defaults? | 2680027366.25 |
| q21 | How many loans are currently 31 to 120 days late? | 21467 |
| q22 | What is the default rate for borrowers with a FICO score of 750 or higher? | 8.89 |
| q23 | What is the default rate for each income verification status? | Not Verified, 14.74; Source Verified, 20.96; Verified, 23.86 |
| q24 | What is the default rate for borrowers who rent compared with those who have a mortgage? | MORTGAGE, 17.23; RENT, 23.23 |
| q25 | What is the average debt-to-income ratio of defaulted loans compared with paid-off loans? | 17.8; 20.15 |
| q26 | What is the default rate by region? | Midwest, 19.78; Northeast, 20.59; South, 20.62; West, 18.8 |
| q27 | How much was funded in each region? | Midwest, 5926987000; Northeast, 7022746325; South, 12279155925; West, 8775319350 |
| q28 | How many loans were issued to borrowers in California? | 314533 |
| q29 | List the number of loans and the default rate for each region, sorted by default rate from highest to lowest. | South, 811199, 20.62; Northeast, 465087, 20.59; Midwest, 403150, 19.78; West, 581232, 18.8 |
| q30 | Which 5 states have the most loans? | CA; NY; TX; FL; IL |
| q31 | Which loan purpose has the highest default rate? | small_business |
| q32 | Which grade has the highest average interest rate? | G |
| q33 | Which 3 states have the highest default rate among states with at least 10,000 resolved loans? | AR; AL; OK |
| q34 | Which sub-grade has the highest default rate among matured loans? | F5 |
| q35 | What was the total amount funded in each year from 2012 to 2015? | 2012, 717942625; 2013, 1982759550; 2014, 3503840175; 2015, 6417608175 |
| q36 | What share of the loans issued in 2018 are grade A or B? | 55.84 |
| q37 | For each year from 2008 to 2018, what was the percentage growth in the number of loans issued compared with the previous year? | 2008, 296.85; 2009, 120.69; 2010, 137.4; 2011, 73.26; 2012, 145.69; 2013, 152.62 … (11 rows) |
| q38 | On average, how many months after issue did defaulted loans make their last payment? | 16.06 |
| q39 | For matured 36-month loans, what is the default rate by grade? | A, 5.49; B, 11.43; C, 18.36; D, 24.03; E, 29.74; F, 34.43 … (7 rows) |
| q40 | What was the default rate of grade E 36-month loans for each vintage from 2013 to 2015? | 2013, 23.31; 2014, 27.03; 2015, 32.84 |
| q41 | What percentage of the total funded amount went to debt consolidation loans? | 59.98 |
| q42 | How does the default rate vary with years of employment, for borrowers whose employment length is known? | 0, 20.54; 1, 20.59; 2, 19.82; 3, 19.99; 4, 19.76; 5, 19.62 … (11 rows) |
| q43 | What month does the data run to? | 2019-03-01 |
| q44 | Among small business loans, what is the default rate for each grade? | A, 12.39; B, 20.9; C, 26.58; D, 32.83; E, 39.94; F, 43.93 … (7 rows) |
