import { demoConditionCategories, demoImagingCategories } from './demoDiagnosticCategories.js'

const sampleOptionsByCategory = {
  mri: ['MRI Brain (sample)', 'MRI Spine (sample)', 'MRI Knee (sample)'],
  'ct-scan': ['CT Brain (sample)', 'CT Chest (sample)', 'CT Abdomen (sample)'],
  'x-ray': ['Chest X-Ray (sample)', 'Knee X-Ray (sample)', 'Spine X-Ray (sample)'],
  ultrasound: ['Abdominal Ultrasound (sample)', 'Pelvic Ultrasound (sample)', '3D/4D Ultrasound (sample)'],
  mammography: ['Digital Mammography (sample)', 'Mammography with Report (sample)', 'Breast Imaging (sample)'],
  tmt: ['Treadmill Test (sample)', 'Exercise ECG (sample)', 'Stress Test (sample)'],
  ecg: ['12-lead ECG (sample)', 'Resting ECG (sample)', 'ECG with Report (sample)'],
  echocardiogram: ['2D Echocardiogram (sample)', 'Color Doppler Echo (sample)', 'Echo with Report (sample)'],
  'dexa-scan': ['DEXA Bone Density Scan (sample)', 'Bone Mineral Density Scan (sample)', 'DEXA Spine (sample)'],
  'health-packages': ['Basic Health Package (sample)', 'Comprehensive Health Package (sample)', 'Wellness Profile (sample)'],
  anaemia: ['Complete Blood Count (sample)', 'Ferritin (sample)', 'Iron Studies (sample)'],
  diabetes: ['Fasting Blood Glucose (sample)', 'HbA1c (sample)', 'Glucose Profile (sample)'],
  heart: ['Lipid Profile (sample)', 'ECG (sample)', 'Cardiac Marker Panel (sample)'],
  liver: ['Liver Function Tests with GGT (sample)', 'Liver Function Test (LFT) (sample)', 'ALT/SGPT (sample)', 'AST/SGOT (sample)', 'Bilirubin Profile (sample)', 'Alkaline Phosphatase (sample)'],
  lungs: ['Spirometry (sample)', 'Pulmonary Function Test (sample)', 'Chest X-Ray (sample)'],
  fertility: ['AMH Test (sample)', 'Semen Analysis (sample)', 'Reproductive Hormone Profile (sample)'],
  kidney: ['Renal Function Profile (sample)', 'Serum Creatinine (sample)', 'Urine Routine Examination (sample)'],
  allergy: ['Total IgE (sample)', 'Allergen-Specific IgE Panel (sample)', 'Allergy Profile (sample)'],
  thyroid: ['TSH (sample)', 'Thyroid Profile (sample)', 'Free T3 and Free T4 (sample)'],
  vitamins: ['Vitamin D (sample)', 'Vitamin B12 (sample)', 'Folate Profile (sample)'],
  fever: ['Complete Blood Count (sample)', 'Malaria Antigen (sample)', 'Dengue Antigen (sample)'],
  bone: ['Bone Mineral Profile (sample)', 'Calcium Profile (sample)', 'Vitamin D (sample)'],
  immunity: ['Immunoglobulin Profile (sample)', 'Immune Cell Profile (sample)', 'Complete Blood Count (sample)'],
  cancer: ['Oncology Marker Panel (sample)', 'Cell Analysis Profile (sample)', 'Imaging Review (sample)'],
  hormones: ['Hormone Profile (sample)', 'Cortisol (sample)', 'Prolactin (sample)'],
  prostate: ['PSA Profile (sample)', 'Prostate Health Panel (sample)', 'Urine Routine Examination (sample)'],
  pregnancy: ['Pregnancy Test (sample)', 'Prenatal Profile (sample)', 'Ultrasound (sample)'],
  hiv: ['HIV-1/2 Antigen-Antibody Test (sample)', 'HIV Screening Test (sample)', 'Confirmatory Test (sample)'],
  tuberculosis: ['TB Screening Test (sample)', 'Sputum Examination (sample)', 'IGRA Test (sample)'],
  'womens-health': ['Women’s Health Profile (sample)', 'Pelvic Ultrasound (sample)', 'Hormone Profile (sample)'],
  'mens-health': ['Men’s Health Profile (sample)', 'Testosterone Profile (sample)', 'PSA Profile (sample)'],
  'child-health': ['Child Health Profile (sample)', 'Paediatric CBC (sample)', 'Vitamin D (sample)'],
  'senior-wellness': ['Senior Wellness Profile (sample)', 'Bone Density Scan (sample)', 'Vitamin B12 (sample)'],
  'bone-joint-health': ['Bone Density Scan (sample)', 'Joint Health Profile (sample)', 'Uric Acid (sample)'],
  'digestive-health': ['Digestive Health Profile (sample)', 'H. pylori Test (sample)', 'Stool Examination (sample)'],
  'eye-health': ['Vision Assessment (sample)', 'Eye Pressure Check (sample)', 'Retinal Imaging (sample)'],
  neurology: ['EEG (sample)', 'Nerve Conduction Study (sample)', 'Brain MRI (sample)'],
}

const mockPrices = [199, 329, 449, 599, 749, 899]
const mockReferencePrices = [399, 549, 699, 899, 1099, 1299]
const categories = [...demoImagingCategories, ...demoConditionCategories]

export const demoDiagnosticListings = Object.fromEntries(categories.map((category) => [
  category.id,
  sampleOptionsByCategory[category.id].map((name, index) => ({
    id: `${category.id}-${index + 1}`,
    name,
    mockPrice: mockPrices[index],
    mockReferencePrice: mockReferencePrices[index],
    sampleCollection: index % 2 === 0 ? 'Home collection · mock option' : 'Lab walk-in · mock option',
    sampleOrder: index,
  })),
]))
