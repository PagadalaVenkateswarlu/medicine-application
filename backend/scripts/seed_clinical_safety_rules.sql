BEGIN;

INSERT INTO public.clinical_interaction_graph (
    salt_a, salt_b, interaction_category, severity, clinical_guidance, source_reference
) VALUES
    ('Warfarin', 'Aceclofenac', 'DRUG_DRUG', 'CONTRAINDICATED', 'High risk of severe gastrointestinal bleeding and elevated INR. Requires immediate doctor review before dispensing.', 'CDSCO / NLEM Clinical Formulary'),
    ('Warfarin', 'Aspirin', 'DRUG_DRUG', 'MAJOR', 'Additive antiplatelet and anticoagulant effect significantly increases bleeding risk unless explicitly co-prescribed by a cardiologist.', 'Indian Pharmacopoeia / Cardiology Guidelines'),
    ('Clopidogrel', 'Omeprazole', 'DRUG_DRUG', 'MAJOR', 'Omeprazole inhibits CYP2C19 and reduces the antiplatelet efficacy of Clopidogrel.', 'CDSCO Drug Safety Alert'),
    ('Atorvastatin', 'Clarithromycin', 'DRUG_DRUG', 'CONTRAINDICATED', 'Strong CYP3A4 inhibition markedly increases statin levels and rhabdomyolysis risk.', 'CDSCO / NLEM Clinical Formulary'),
    ('Telmisartan', 'Spironolactone', 'DRUG_DRUG', 'MAJOR', 'Combined use increases risk of life-threatening hyperkalemia.', 'NLEM Hypertension Protocol'),
    ('Sildenafil', 'Isosorbide Mononitrate', 'DRUG_DRUG', 'CONTRAINDICATED', 'Co-administration may cause severe hypotension.', 'CDSCO Contraindication List'),
    ('Glimepiride', 'Fluconazole', 'DRUG_DRUG', 'MAJOR', 'Increases hypoglycemia risk.', 'Indian Clinical Pharmacology Reference'),
    ('Levothyroxine', 'Calcium Carbonate', 'DRUG_DRUG', 'MODERATE', 'Calcium can reduce levothyroxine absorption. Separate doses by at least 4 hours.', 'Indian Thyroid Society Guidelines'),
    ('Warfarin', 'Guggul (Commiphora wightii)', 'DRUG_HERB', 'MAJOR', 'May potentiate bleeding risk.', 'Ayurvedic Pharmacopoeia / Herb-Drug Registry'),
    ('Metformin', 'Karela (Momordica charantia)', 'DRUG_HERB', 'MODERATE', 'Concentrated supplements may increase hypoglycemia risk.', 'Ayurvedic Pharmacopoeia / Herb-Drug Registry'),
    ('Alprazolam', 'Ashwagandha (Withania somnifera)', 'DRUG_HERB', 'MODERATE', 'Additive sedation is possible.', 'Ayurvedic Pharmacopoeia / Herb-Drug Registry'),
    ('Atorvastatin', 'St. John''s Wort', 'DRUG_HERB', 'MAJOR', 'May reduce statin bioavailability.', 'Clinical Herb-Drug Interaction Database')
ON CONFLICT (salt_a, salt_b) DO UPDATE SET
    interaction_category = EXCLUDED.interaction_category,
    severity = EXCLUDED.severity,
    clinical_guidance = EXCLUDED.clinical_guidance,
    source_reference = EXCLUDED.source_reference;

INSERT INTO public.renal_dosing_rules (salt_name, egfr_cutoff, adjustment_note) VALUES
    ('Metformin', 30.00, 'Contraindicated below eGFR 30 due to lactic acidosis risk. Escalate to the treating physician.'),
    ('Metformin', 45.00, 'Verify renal-adjusted dosing for eGFR 30-45.'),
    ('Sitagliptin', 45.00, 'Requires renal dose reduction.'),
    ('Pregabalin', 60.00, 'Requires renal dose reduction for eGFR below 60.'),
    ('Enoxaparin', 30.00, 'Verify renal-adjusted treatment or prophylaxis dosing.'),
    ('Allopurinol', 45.00, 'Verify low starting dose for renal impairment.')
ON CONFLICT (salt_name, egfr_cutoff) DO UPDATE SET adjustment_note = EXCLUDED.adjustment_note;

INSERT INTO public.cdsco_recall_registry (batch_number, drug_name, manufacturer, reason, alert_date)
VALUES ('SYN-BATCH-001', 'Demo Paracetamol 500mg Tablets', 'Synthetic QA Pharma Ltd', 'STAGING TEST ALERT: sample batch failed dissolution test.', CURRENT_DATE)
ON CONFLICT (batch_number, drug_name) DO UPDATE SET
    reason = EXCLUDED.reason,
    alert_date = EXCLUDED.alert_date,
    synced_at = NOW();

GRANT SELECT, INSERT, UPDATE ON public.cdsco_recall_registry TO app_runtime;
GRANT SELECT ON public.clinical_interaction_graph, public.renal_dosing_rules TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.caregiver_links TO app_runtime;
GRANT SELECT, INSERT ON public.adherence_logs, public.caregiver_alerts TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON public.clinical_escalation_queue TO app_runtime;
COMMIT;
