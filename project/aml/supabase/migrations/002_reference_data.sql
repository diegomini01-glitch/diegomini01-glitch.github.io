-- AML learning platform — 002 reference data and configuration (no answer keys here)

insert into aml.source_documents (id, title, version_label, sha256, pages, file_path, active) values
 ('BOE-A-2010-6737@2026-11-25',
  'Ley 10/2010, de 28 de abril, de prevención del blanqueo de capitales y de la financiación del terrorismo',
  'Texto consolidado del BOE actualizado a 25 de noviembre de 2026',
  '6036b2596ebf6ded883c63e79b02cebc557c9ad0e71baad8fcc1fe9c3ab407d1', 64,
  'blanqueo/assets/Blanqueado.pdf', true)
on conflict (id) do nothing;

-- exam_questions / current_share from the project requirements; pages from the PDF index.
insert into aml.chapters (id, ord, title, article_range, pdf_page_start, pdf_page_end, exam_questions, current_share, stage, pass_total_pct, pass_chapter_pct) values
 ('CH1', 1, 'Disposiciones generales',            'Arts. 1–2',   7, 10, 15, 1.000, 'I-II',    80, 80),
 ('CH2', 2, 'De la diligencia debida',             'Arts. 3–16', 10, 20, 30, 0.900, 'I-II',    80, 80),
 ('CH3', 3, 'De las obligaciones de información',  'Arts. 17–25', 20, 24, 25, 0.850, 'III-V',  80, 80),
 ('CH4', 4, 'Del control interno',                 'Arts. 26–33', 24, 31, 25, 0.800, 'III-V',  80, 80),
 ('CH5', 5, 'De los medios de pago',               'Arts. 34–37', 31, 34, 15, 0.750, 'III-V',  80, 80),
 ('CH6', 6, 'Otras disposiciones',                 'Arts. 38–43', 34, 38, 20, 0.700, 'VI-VIII', 80, 80),
 ('CH7', 7, 'De la organización institucional',    'Arts. 44–49', 38, 46, 25, 0.650, 'VI-VIII', 80, 80),
 ('CH8', 8, 'Del régimen sancionador',             'Arts. 50–65', 46, 55, 30, 0.600, 'VI-VIII', 80, 80),
 ('COMP',9, 'Preámbulo y disposiciones complementarias', 'Preámbulo, DA, DT, DD y DF', 6, 64, 15, 0.600, 'COMP', 80, 80),
 ('FINAL',10,'Simulacro final',                    'Toda la Ley', 1, 64, 60, 1.000, 'FINAL',  85, 85)
on conflict (id) do nothing;

insert into aml.exam_configurations (key, value) values
 -- [easy L1-2, medium L3, advanced L4-5] percentages per stage
 ('difficulty_mix', '{"I-II":[50,40,10],"III-V":[25,50,25],"VI-VIII":[10,40,50],"COMP":[10,40,50],"FINAL":[5,30,65]}'),
 -- theoretical percentage per stage (practical = 100 - value)
 ('theory_pct', '{"I-II":70,"III-V":50,"VI-VIII":30,"COMP":50,"FINAL":30}'),
 ('retry_mix', '{"new":60,"failed":30,"reinforce":10}'),
 ('final_exam', '{"min_per_module":4,"max_share_per_module":0.2}'),
 ('timing', '{"grace_ms":2000}'),
 ('selection', '{"recent_days":7,"max_generation_retries":5,"mix_tolerance_abs":2,"mix_tolerance_rel":0.15}'),
 ('practice', '{"default_questions":12,"max_questions":40}'),
 ('mastery', '{"alpha":0.35,"ladder_days":[1,3,7,14,30],"mastered":80,"needs_review":60}'),
 ('classification', '{"insuficiente":60,"necesita_repasar":80,"aprobado":90}')
on conflict (key) do nothing;
