# Knowledge base

Every file used to train the model or to answer with sources. Checksums are SHA-256.

## Public documents (shared by every customer)

Downloaded from the publishers on 23 December 2026. Not committed: check each publisher's terms before sharing them.

| File | Title | Publisher | Training | Chat sources | Checksum |
|---|---|---|---|---|---|
| [ghg_corporate_standard.pdf](https://ghgprotocol.org/sites/default/files/standards/ghg-protocol-revised.pdf) | GHG Protocol Corporate Standard | WRI / WBCSD | Yes | Yes | `cfcda4dd20a0b0936b30e5e5c7c635c26efdfa770d29c1004f549bf082c0fe3c` |
| [ghg_scope2_guidance.pdf](https://ghgprotocol.org/sites/default/files/2023-03/Scope%202%20Guidance.pdf) | GHG Protocol Scope 2 Guidance | WRI / WBCSD | Yes | Yes | `b4f17030e5d723d5b9b65ed85592c5449dafe4f798eb845ed9db0465893c894a` |
| [gri_305_emissions.pdf](https://globalreporting.org/pdf.ashx?id=12510) | GRI 305: Emissions 2016 | GRI | Yes | Yes | `fd6c10b99940e4ab96ba810658cebf182e7c0389af71f7444fa9ecf2038c3a1c` |
| [brsr_format.pdf](https://www.sebi.gov.in/sebi_data/commondocs/may-2021/Business%20responsibility%20and%20sustainability%20reporting%20by%20listed%20entitiesAnnexure1_p.PDF) | BRSR format (Annexure I) | SEBI | Yes | Yes | `056f2e33aed0d29bceead3784d6353c64974b66bf1bb505441084ad5472eb2ee` |
| [brsr_guidance_note.pdf](https://www.sebi.gov.in/sebi_data/commondocs/may-2021/Business%20responsibility%20and%20sustainability%20reporting%20by%20listed%20entitiesAnnexure2_p.PDF) | BRSR guidance note (Annexure II) | SEBI | Yes | Yes | `23af79ff102507af0360cffe9bcc3e51af308ae0387d5e5d01a2fa412add714a` |
| [brsr_core_2023.pdf](https://www.sebi.gov.in/sebi_data/commondocs/jul-2023/Annexure_I-Format-of-BRSR-Core_p.pdf) | BRSR Core format (2023) | SEBI | Yes | Yes | `af422e91962868a5a953de8f49de6ece6dc2356791abddadcefd59cf75fb50dd` |
| [gri_brsr_linkage.pdf](https://www.globalreporting.org/media/ioqnxtmx/sebi_brsb_gri_linkage_doc.pdf) | Linking the GRI Standards and the SEBI BRSR Framework | GRI | Yes | No (over 25 MB) | `74a52df42e6b37b1b5d6a201adc4c9043571ed25e19de7d3c8215b11845b8ece` |
| [epa_factors_hub_2025.pdf](https://www.epa.gov/system/files/documents/2025-01/ghg-emission-factors-hub-2025.pdf) | GHG Emission Factors Hub 2025 | US EPA | Yes | Yes | `5d07c678fae6783623acb1e23faa4a7c46268ee6c5a0654c9e49c50de7caf924` |
| [uk_conversion_factors_2025_condensed.xlsx](https://assets.publishing.service.gov.uk/media/6846a4e6d25e6f6afd4c0180/ghg-conversion-factors-2025-condensed-set.xlsx) | UK GHG conversion factors 2025 (condensed) | UK Government | Yes | Yes | `666f5a0001cf7205f882c1c3f8baa940d2f315928171794a2f6440e850560fbb` |
| [cea_baseline_user_guide.pdf](https://cea.nic.in/api/cdm-report-version/view-pdf/en/74) | CO2 Baseline Database User Guide, version 19.0 | CEA, Government of India | Yes | Yes | `3971101cef8ef45622735eb622e146002fae4a8c7570979ce2ead49d390110c1` |

The CEA guide is version 19.0, not necessarily the latest.

## Northwind sample files (one customer's own)

| File | Access | Training | Checksum |
|---|---|---|---|
| ESG_Data_Collection_SOP.pdf | All staff | Northwind's versions only | `8edef6b58bbf1d124e5e2cbc072947d99aadde71e7463334a6f5fafe9483ba7f` |
| Emission_Factor_Selection_Policy.pdf | All staff | Northwind's versions only | `2946d8a0ae4d0a6f1ca2ea6ed7a9e5073895ad225c2ac20e36f5a15d63c0d242` |
| Facility_Data_FY2025-26.xlsx | All staff | No pairs; used by calculations | `6049fec6d3734f67a0b6051d1ff8042b209655bf2c887ef2cac750a5986f002a` |
| Facility_Onboarding_Guide.docx | All staff | Northwind's versions only | `071801adca49da73e046c87f703110c65c9f8c7bb78ef50184e25edee43e5976` |
| Finance_Carbon_Budget_Memo.docx | Finance only | Never (restricted) | `b900517b90d9406e7037e9ce5ac50db6bad868dc68091b5382607ae462c0e7d9` |
| Vendor_Guidelines.pdf | All staff | Northwind's versions only | `efa55d546479689607522f3cd0b522f2443098c4cf8d3e5e8f8b98d5fb4bbc84` |
| emission_factors.csv | All staff | No pairs; used by calculations | `6cd3d742f52d137bb74ba3d05df55547ce13b63272022f558bc3e83b8e3284ad` |

The shared model is trained on the public documents only. A customer's version is trained on the shared data plus that customer's own examples, never another customer's.

## Training data built from these files

In the [v1.0 release](https://github.com/jaygulani297-commits/knowledge-copilot/releases/tag/v1.0), not in git:
1,038 public passages, 13 Northwind passages, 3,734 generated pairs from two passes, and the final
`train.jsonl` (4,616 rows) and `val.jsonl` (377 rows). It contains text copied from the publishers'
documents, so their terms apply to it as well.
