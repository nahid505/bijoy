-- Expense heads typed with the single-code-point ড় ঢ় য় looked identical to the NFC spelling but were a
-- different string, so "মাসিক মিল ভাড়া" showed twice. Rewrite stored names to the NFC form.
UPDATE "RentedMillExpense" SET "category" = TRIM(REPLACE(REPLACE(REPLACE("category", 'ড়', 'ড়'), 'ঢ়', 'ঢ়'), 'য়', 'য়'));
UPDATE "RentedMillSettings" SET "expenseCategories" = REPLACE(REPLACE(REPLACE("expenseCategories", 'ড়', 'ড়'), 'ঢ়', 'ঢ়'), 'য়', 'য়');
