-- PostgreSQL Migration: Freeze & Backfill appliedLayoutSnapshot
-- Deterministic migration: direct links, owned master doc materialization,
-- and freezing prior implicit named overrides into explicit snapshots.

BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE;

SET LOCAL lock_timeout = '8s';
SET LOCAL statement_timeout = '60s';
SET LOCAL jit = off;

-- 1. Table locks
LOCK TABLE "Chapter", "MasterLayout", "Presentation", "PresentationSlide", "SlideDefinition" IN SHARE ROW EXCLUSIVE MODE;

-- 2. Add nullable jsonb appliedLayoutSnapshot to SlideDefinition and PresentationSlide only
ALTER TABLE "SlideDefinition" ADD COLUMN "appliedLayoutSnapshot" JSONB;
ALTER TABLE "PresentationSlide" ADD COLUMN "appliedLayoutSnapshot" JSONB;

-- 3. Refuse before writes any foreign-chapter direct SlideDefinition or PresentationSlide or activeChapterMaster references
DO $$
DECLARE
  v_foreign_sd TEXT;
  v_foreign_ps TEXT;
  v_foreign_ch TEXT;
BEGIN
  -- Foreign-chapter SlideDefinition references
  SELECT string_agg(sd.id || ' (masterLayoutId: ' || sd."masterLayoutId" || ')', ', ')
  INTO v_foreign_sd
  FROM "SlideDefinition" sd
  JOIN "MasterLayout" ml ON sd."masterLayoutId" = ml.id
  WHERE sd."chapterId" != ml."chapterId";

  IF v_foreign_sd IS NOT NULL THEN
    RAISE EXCEPTION 'Foreign-chapter direct SlideDefinition reference detected: %', v_foreign_sd;
  END IF;

  -- Foreign-chapter PresentationSlide references
  SELECT string_agg(ps.id || ' (masterLayoutId: ' || ps."masterLayoutId" || ')', ', ')
  INTO v_foreign_ps
  FROM "PresentationSlide" ps
  JOIN "Presentation" p ON ps."presentationId" = p.id
  JOIN "MasterLayout" ml ON ps."masterLayoutId" = ml.id
  WHERE p."chapterId" != ml."chapterId";

  IF v_foreign_ps IS NOT NULL THEN
    RAISE EXCEPTION 'Foreign-chapter direct PresentationSlide reference detected: %', v_foreign_ps;
  END IF;

  -- Foreign-chapter activeChapterMaster references
  SELECT string_agg(c.id || ' (activeMasterLayoutId: ' || c."activeMasterLayoutId" || ')', ', ')
  INTO v_foreign_ch
  FROM "Chapter" c
  JOIN "MasterLayout" ml ON c."activeMasterLayoutId" = ml.id
  WHERE c.id != ml."chapterId";

  IF v_foreign_ch IS NOT NULL THEN
    RAISE EXCEPTION 'Foreign-chapter activeChapterMaster reference detected: %', v_foreign_ch;
  END IF;
END $$;

-- Current campaign scope is attested when either existing campaign chapter is present.
-- Empty/new databases still accept this compatible additive migration. Other databases
-- freeze their existing owned selections under the same ambiguity checks below.
CREATE TEMP TABLE "_snapshot_campaign_scope" ON COMMIT DROP AS
SELECT EXISTS (SELECT 1 FROM "Chapter" WHERE id IN ('199125fb-203f-43b3-bdd9-6dec7ff78a3e','289a3115-e6a5-4836-af88-f85cf1afc58e')) AS enforce;
CREATE TEMP TABLE "_snapshot_expected_direct"(id text PRIMARY KEY, master_id text NOT NULL) ON COMMIT DROP;
INSERT INTO "_snapshot_expected_direct" VALUES
('02593602-e5a1-48f8-8f38-a41c96452884','5ef97666-84cd-48f8-897e-c4eaadaef3bc'),
('070d3b52-4688-44eb-a194-cd0171c48daa','3db5d77d-0414-4667-a9b3-241c2e3e0ea6'),
('0a3d99bb-2140-4614-83f2-3e796dbcda6f','02094ffa-ac30-4154-8085-799f25c4c6e6'),
('0c46c6d3-6489-4c0d-9e30-64e11b8817bf','33e1955e-ee87-4538-9837-654679e911dd'),
('0ca78e31-af64-458e-bf5e-10f23df7fead','33e1955e-ee87-4538-9837-654679e911dd'),
('12a2cb61-8fee-4ae1-9e53-3ddce38bb5b7','02094ffa-ac30-4154-8085-799f25c4c6e6'),
('166dbcc1-e4d4-4369-a128-45a5d54d9fd4','e2d8a475-9d27-495e-bc9b-90fc1debeab1'),
('1af66e25-0abf-4522-832c-05753b9e9a40','efaeea37-c258-408e-a6f6-3949309e53bc'),
('1bb51327-e3a3-4bfd-884c-4c2cb4e20dea','4e8f47fe-96db-4906-80e6-1f791995efc7'),
('1e5e983e-6123-4ce6-9378-b07e01265c9f','e2d8a475-9d27-495e-bc9b-90fc1debeab1'),
('210a1053-4417-475c-9655-28cffe3e8977','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('2279a30f-3db8-479d-be15-8c9e54db4c13','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('25e05189-4013-4c55-aa5f-e6f8403aa138','33e1955e-ee87-4538-9837-654679e911dd'),
('2fb316ab-e139-49f8-99c3-7498035e8d09','fc2fda8c-2d7c-4542-917e-f5ec066591fa'),
('382365c7-436c-453a-a386-8533a5a3ba24','02094ffa-ac30-4154-8085-799f25c4c6e6'),
('418747aa-849c-46d1-9692-d6e22250fab6','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('42c883e9-1310-4052-86da-039d8d8df03f','02094ffa-ac30-4154-8085-799f25c4c6e6'),
('4396c325-3d39-4a43-9eb0-2f1416b95a97','82207539-a8d1-4a63-9d4d-0a383f741419'),
('45669047-21a9-4419-bd5e-256422957fd8','45aacb2a-9e56-4952-aba3-2df5f8efd411'),
('49bf9027-d5a6-48e9-907e-934c1d353389','02094ffa-ac30-4154-8085-799f25c4c6e6'),
('4a817990-5fc4-444d-ab2e-f31267cff13c','02094ffa-ac30-4154-8085-799f25c4c6e6'),
('4b495085-0bc8-4dcc-92c8-ba711fbcb736','5ef97666-84cd-48f8-897e-c4eaadaef3bc'),
('50463a2e-2e7d-40ba-9c09-31881bd64f2b','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('5f4b8e71-4e47-44c5-963e-2738ffb1e615','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('60004333-ca73-42a0-ac5f-405fe563f6ac','33e1955e-ee87-4538-9837-654679e911dd'),
('611f7e93-1d2b-45f0-a494-7c7f3ad80dd0','6cfd16dd-b481-4569-b9d7-a104438be0d6'),
('65633025-6ee8-49fd-91ae-d8fad29db5bc','460db28c-8685-4202-9621-b8054fe91783'),
('672ee7cb-5399-4090-950a-7c8b43b15953','02094ffa-ac30-4154-8085-799f25c4c6e6'),
('6a0259a9-f626-49d8-b26f-f0bd1b95afab','efaeea37-c258-408e-a6f6-3949309e53bc'),
('717864e2-ff4e-4be3-b2cd-3a22117ab05b','460db28c-8685-4202-9621-b8054fe91783'),
('732c7883-c707-4992-8b71-f0ff3a9ccafc','efaeea37-c258-408e-a6f6-3949309e53bc'),
('73d97981-c059-49a7-942e-c17f325cea31','460db28c-8685-4202-9621-b8054fe91783'),
('754388af-2dcf-4ef1-b700-55206a82750d','efaeea37-c258-408e-a6f6-3949309e53bc'),
('7e7bd037-117b-4f02-92b7-a81d4968be51','e97136ad-cffd-4f97-988f-6b3c58370588'),
('85ca4698-dccd-4c32-ac3d-9c6464ba85f0','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('86407197-5818-4366-9f9a-5598698df5ba','cc3828cf-db44-4be8-b8e2-84a5616775f7'),
('86679b21-a96b-4764-9887-b4a5be2b0cb9','02094ffa-ac30-4154-8085-799f25c4c6e6'),
('88afe812-5c81-48e9-aaf2-6aa8ee754f4b','460db28c-8685-4202-9621-b8054fe91783'),
('88bec86a-7c52-4dce-ac4c-920d3a611bbe','33e1955e-ee87-4538-9837-654679e911dd'),
('8a5b2742-7bf9-483b-acea-63a6782dad19','0a1f8b43-f806-4452-a423-ac5d1f3c7c92'),
('944bdc92-8ec2-412c-9e36-0f4ba60fdeef','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('95dca0db-41b3-447c-b875-601c8e2eee6a','015c1c6e-edc2-4517-8c79-fdfa8171a0ed'),
('9acaef57-5df7-4231-9cda-6cf5c9cc0b50','686c11cd-d524-4255-bfa1-aed268fa0dd5'),
('9dfc6a26-61f3-4920-a1b4-2c6e0a4cab8f','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('9e21aac9-7012-41f3-a3a7-54798cde3615','9b09ab35-314d-4ab9-bd43-3bf6318270f9'),
('9e267d8a-8494-465b-8946-850b72571641','686c11cd-d524-4255-bfa1-aed268fa0dd5'),
('9fd2fc9e-9ff9-46a1-9573-f6ea332e7cd5','e2d8a475-9d27-495e-bc9b-90fc1debeab1'),
('a483e13f-2014-41c4-a30f-402a43aedb21','0a1f8b43-f806-4452-a423-ac5d1f3c7c92'),
('a93581c4-6315-408d-9d4e-31553049d912','1dac58fc-9f24-4976-88d3-e55cddcf3bbf'),
('b7542f2f-429a-4e01-b786-0f65fec8e3c2','efaeea37-c258-408e-a6f6-3949309e53bc'),
('b9284e47-8fb4-4eaf-841b-e28cc59bf692','4e8f47fe-96db-4906-80e6-1f791995efc7'),
('b97f37b8-09d6-4dc2-ae1b-ca270de163c2','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('bacce70b-8c5d-4f06-8857-093373bc9766','02094ffa-ac30-4154-8085-799f25c4c6e6'),
('bfe43ae5-9b1e-4103-94f3-5b21c3eb251f','33e1955e-ee87-4538-9837-654679e911dd'),
('cc8963f4-5ea3-4acf-bb4c-7e8249cba38a','19a25d43-1525-4e2d-aa8e-e168b33fe629'),
('d5c5af9f-ce58-4d1d-bfbd-6e3f18c5f3fb','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('d8eab616-9d26-436d-b81b-a3d6a88b1e26','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('da6464d7-a2e6-46d0-b240-f1e6c78e64a4','e97136ad-cffd-4f97-988f-6b3c58370588'),
('de255839-bf1d-4ef7-8df0-5c10a76b5b4f','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('e24a3cbe-87c5-4987-a55b-84b642f15813','efaeea37-c258-408e-a6f6-3949309e53bc'),
('e5e256f1-060e-4a07-bebf-1b98d16752f0','e5f6ea3f-da4c-4c93-9170-3cbde95ec249'),
('e6df9561-4b63-4cd7-a887-4655f5aeda2c','d0680031-e271-4a54-823f-55a4afd0b8aa'),
('e8145777-93ca-4ead-86d2-e89f547d9cc9','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('ea962efc-8c48-40df-8589-69b110ca862d','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('f34de4fc-9de8-4a25-bc49-ac920ebbc11e','33e1955e-ee87-4538-9837-654679e911dd'),
('f42f5a75-2d1e-4238-9994-3b5bcbd407f0','251f1b0e-f77d-43b3-895d-a5365eb1cf2c'),
('f6945994-8c86-4809-90a7-02be089ed26f','02094ffa-ac30-4154-8085-799f25c4c6e6'),
('f7ba6dcd-ba36-4df7-a070-91963122a486','6e492c12-f929-4570-aa1a-31dfcb54e2ee'),
('f8e6a940-877b-4731-8c3c-0adf137f9e9e','7d4ff7e2-7b0b-42ae-bcb6-8b9485062d52'),
('fc8a3a22-402e-47ba-9f3c-121d31daf064','02094ffa-ac30-4154-8085-799f25c4c6e6'),
('ff87d719-7a36-4e6b-a25a-65bbdc3d3461','2c5ebb6b-24ec-4209-8f82-f16f0fcff134');
CREATE TEMP TABLE "_snapshot_expected_implicit"(id text PRIMARY KEY, master_id text NOT NULL) ON COMMIT DROP;
INSERT INTO "_snapshot_expected_implicit" VALUES
('0355cb5e-a147-45ab-a3f6-f2f239cedd60','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('053f4745-6c9c-46b9-973b-c2686c8215ea','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('08b83f2e-ebe5-4450-8ccf-c6a0b06f184f','22572958-3673-4f3b-8f8d-102f7174391c'),
('0a8e4b92-24ba-40ff-bcbd-9505f1f2d508','4e4f5a27-5b1d-4c71-95cf-7fdf2b321b72'),
('0b442921-196b-4bc1-8862-1527d5926013','64e020b5-75b4-4843-88ea-88cc26ea8730'),
('0c8c311b-e0bb-4537-b421-689370139984','635bab92-f916-4278-a92e-1f3b3799ab78'),
('0f13ddbb-9b14-4f86-bb9e-0432c81e0d5f','ceed04a6-1690-4b2a-bddf-45ec34cbeb28'),
('0f97f0f6-76ef-4522-b180-c025766403d2','635bab92-f916-4278-a92e-1f3b3799ab78'),
('11e33745-bc64-40ed-b121-60d1b9df4ac6','ceed04a6-1690-4b2a-bddf-45ec34cbeb28'),
('129de74c-030e-4067-a273-5cef4095750b','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('1959007a-1d7b-429f-b51e-58071815a16e','80eacfd0-9e02-4a56-838e-3f6c826b2ef8'),
('19e5856a-b689-4d40-8c76-394e700d2a29','76a882fb-c81b-4b26-be8e-a819951545ba'),
('1bfa72e3-7054-4db8-84cc-539343c34503','ceed04a6-1690-4b2a-bddf-45ec34cbeb28'),
('1e125a0e-2c1b-40c6-9ec9-82d1760b4bbe','f19f9a34-ad4f-48d3-9651-3b211257d460'),
('27bb1b01-c055-46ed-a5c5-0535f70f8bd3','ed7b7248-4770-4c2b-90d0-dbfa1bfc9567'),
('284103a3-0775-4f63-adf8-dfb9a543f6af','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('34d370a7-ddf0-43ec-9813-0c4742ea66d2','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('35002552-44a6-42f7-bac1-8503b954bd69','f79bfcc2-93ad-41ad-b1ac-55ecea861341'),
('3679ccda-556d-45aa-8b7c-feebc15ab96b','f19f9a34-ad4f-48d3-9651-3b211257d460'),
('37d1a93e-f630-44e2-be62-8668f665fbdb','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('38756e57-debd-4de7-8a69-91d3a373c0f0','64e020b5-75b4-4843-88ea-88cc26ea8730'),
('3b47dcca-3396-4502-82e4-0db2bfb1da8b','76a882fb-c81b-4b26-be8e-a819951545ba'),
('3bfd8e68-1e26-4629-a50f-36ebbc52d98e','635bab92-f916-4278-a92e-1f3b3799ab78'),
('3d8cecd7-8a53-4baa-b6a3-0026586c044c','a6c3d61a-87ee-465b-a9dd-d7cf548c93cf'),
('402209c9-5d97-4879-8ee1-c29649b89eaa','251f1b0e-f77d-43b3-895d-a5365eb1cf2c'),
('408bd8de-9167-46bd-9cd2-92640431ee66','22572958-3673-4f3b-8f8d-102f7174391c'),
('44e5f1d4-73e9-49b3-ab3a-fcac9e4cb420','ceed04a6-1690-4b2a-bddf-45ec34cbeb28'),
('486ed702-0c53-4bf7-aabf-8718b60bb85a','22572958-3673-4f3b-8f8d-102f7174391c'),
('49d26d26-cc4c-4e5e-876c-7ad13ac77d4f','f19f9a34-ad4f-48d3-9651-3b211257d460'),
('4aef1d3a-0d6f-4d02-8f4d-9b03bc56f50c','22572958-3673-4f3b-8f8d-102f7174391c'),
('4c51525f-3bbf-4677-be2d-c3fb3faaee7f','f19f9a34-ad4f-48d3-9651-3b211257d460'),
('5066f6d6-a675-4f91-bcfb-82ba49136fe1','22572958-3673-4f3b-8f8d-102f7174391c'),
('51356333-d58a-410a-8201-8ab8e1e250e8','22572958-3673-4f3b-8f8d-102f7174391c'),
('53dd0d5f-ec7a-48ff-a577-78d62bfb3e9e','f19f9a34-ad4f-48d3-9651-3b211257d460'),
('551e8e94-9baf-4bf2-81ce-011c526caf0f','22572958-3673-4f3b-8f8d-102f7174391c'),
('569f91f9-128c-48b0-97e1-c29ed5f8298a','ac3fa7ed-e8c5-41eb-9e20-329ecaaa6508'),
('590d0a39-d07a-4e25-8207-dae6fd1c7042','f19f9a34-ad4f-48d3-9651-3b211257d460'),
('59affb09-7209-42d3-b9a1-6d633001adfb','80eacfd0-9e02-4a56-838e-3f6c826b2ef8'),
('661a97bc-b241-4b49-a774-137ae057d69b','64e020b5-75b4-4843-88ea-88cc26ea8730'),
('68921498-26a1-492e-b104-5e3bd6c17150','22572958-3673-4f3b-8f8d-102f7174391c'),
('68dc309a-8594-4908-9a65-69f5a6cd28dc','22572958-3673-4f3b-8f8d-102f7174391c'),
('696e2e18-0c8a-4565-8c3d-eb5322d64584','113476a2-7ad8-4983-92c4-4bb0664648fc'),
('69868372-8741-4589-8b53-339e66acd102','22572958-3673-4f3b-8f8d-102f7174391c'),
('6de34672-0823-42bc-897b-21342f8a7230','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('6e44b3df-b64a-4f8b-b4fc-5d5fa08cdc05','f19f9a34-ad4f-48d3-9651-3b211257d460'),
('72a7ecac-7377-4c71-bd12-275eb125cfcd','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('76b95cd8-638c-4837-96f8-4557fa5bfc64','22572958-3673-4f3b-8f8d-102f7174391c'),
('7a117f7a-14ef-401b-8512-dd030f89cfc6','80eacfd0-9e02-4a56-838e-3f6c826b2ef8'),
('7bad755e-3d45-42de-9a2e-4168de68a7d0','22572958-3673-4f3b-8f8d-102f7174391c'),
('7e8c084a-205a-429c-a7dc-4a0277b4873f','ceed04a6-1690-4b2a-bddf-45ec34cbeb28'),
('81496d1a-8942-488a-8ba5-1514f96022d0','22572958-3673-4f3b-8f8d-102f7174391c'),
('82049020-a1c5-46ed-9c03-eb35c8287708','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('8291d2e4-cbe8-4837-9d3b-c88f636b47ce','22572958-3673-4f3b-8f8d-102f7174391c'),
('82fdd236-b442-497a-8502-5a79c418b85c','635bab92-f916-4278-a92e-1f3b3799ab78'),
('86886555-8578-43c9-b353-9aff47db4681','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('8ac03e6d-82c7-4357-9cd5-5137a0b3780b','76a882fb-c81b-4b26-be8e-a819951545ba'),
('8afc2f09-3557-4466-87bb-4c484262ef85','22572958-3673-4f3b-8f8d-102f7174391c'),
('8b40acd7-6a8f-4a67-9e0f-43529ab7bb43','22572958-3673-4f3b-8f8d-102f7174391c'),
('8c51445a-d141-468c-89f0-b13945ab651b','f19f9a34-ad4f-48d3-9651-3b211257d460'),
('91ef22dd-296d-4cd9-9806-54ee7bf5cb23','22572958-3673-4f3b-8f8d-102f7174391c'),
('967cf9cc-4a05-471b-8517-d727a2e07519','76a882fb-c81b-4b26-be8e-a819951545ba'),
('9705e097-19f8-4407-afbd-8e044d7a877c','80eacfd0-9e02-4a56-838e-3f6c826b2ef8'),
('9759d792-4ec6-4301-8779-72402ba0f54e','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('98291290-a83d-4bf9-9926-cc290903c28c','22572958-3673-4f3b-8f8d-102f7174391c'),
('98fc2174-381b-4950-a8e3-6dd6b3ee1012','113476a2-7ad8-4983-92c4-4bb0664648fc'),
('999785a9-f171-4c17-8394-4b631c2d1a53','ceed04a6-1690-4b2a-bddf-45ec34cbeb28'),
('9a8111db-9ed2-4055-b33c-440c4530c68c','76a882fb-c81b-4b26-be8e-a819951545ba'),
('9cc8bbad-e475-4832-9f90-17547c3c9e7c','2da59983-ed25-496c-bef0-bed73924fe9d'),
('9ea170f6-e25f-47fc-b38a-b00f7df85713','22572958-3673-4f3b-8f8d-102f7174391c'),
('9f58750e-3027-4316-afca-1992b7034d19','64e020b5-75b4-4843-88ea-88cc26ea8730'),
('a03fdb5c-2522-44f2-95a9-18bb25a13d54','22572958-3673-4f3b-8f8d-102f7174391c'),
('a6d5768e-c6c0-4ca2-96b3-e50ea65de4ad','ceed04a6-1690-4b2a-bddf-45ec34cbeb28'),
('a8998808-c452-44f5-832f-186acaf44ffa','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('a903ac61-dbc3-4d06-b00f-bbdc7c6ecf87','76a882fb-c81b-4b26-be8e-a819951545ba'),
('ab37d21e-2d1b-4bb4-9d13-d6339dfef120','ceed04a6-1690-4b2a-bddf-45ec34cbeb28'),
('ab7e736b-c43a-49f7-8af4-a52e11c6c1fd','635bab92-f916-4278-a92e-1f3b3799ab78'),
('accaa8d7-e63a-4cbb-97af-be02b327c540','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('ad81ad6f-2709-48a2-a7cf-62abfe9f7f16','635bab92-f916-4278-a92e-1f3b3799ab78'),
('b090c7cc-5426-477c-a169-4806002474c7','22572958-3673-4f3b-8f8d-102f7174391c'),
('b0c68f15-8a03-4fc6-9f52-10331e359768','80eacfd0-9e02-4a56-838e-3f6c826b2ef8'),
('b6c0f1af-94cf-4c14-8028-4a97573ae525','22572958-3673-4f3b-8f8d-102f7174391c'),
('b7d0040e-ebd1-45a9-bc24-7d222d1bf5f3','ceed04a6-1690-4b2a-bddf-45ec34cbeb28'),
('b818bc15-4104-4ba6-92b7-263cf2887278','1feec28b-fde9-481b-9830-7c8ba5bceafd'),
('b9f71927-16c8-415c-bb44-727d06af4669','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('bcabe846-e2fb-4af8-b2db-87c1a548cb2c','9745558d-05e3-425c-a19e-1090dd29b65f'),
('bd880092-3e79-4d95-b14c-3b591e2361c8','22572958-3673-4f3b-8f8d-102f7174391c'),
('c1cedbfc-b9b3-4f7f-b889-5b25e5166730','635bab92-f916-4278-a92e-1f3b3799ab78'),
('c3861769-fb4e-4119-9542-f5e51105071c','22572958-3673-4f3b-8f8d-102f7174391c'),
('c3e61125-7445-45a9-8284-4a7dc83bf7f7','f19f9a34-ad4f-48d3-9651-3b211257d460'),
('c4f04b39-c17b-437c-b5fd-15368b8694d2','22572958-3673-4f3b-8f8d-102f7174391c'),
('c98103c4-fd53-48d7-ba84-8fd412ee9918','76a882fb-c81b-4b26-be8e-a819951545ba'),
('cab3637e-8395-4092-915d-d4e359f28148','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('cbc96b3f-98a0-4e2f-90bc-fa4d9d27b4c5','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('ccd60371-7155-4cde-8fc1-dc3c467d2c4d','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('d005a82a-b05f-460b-a0e6-80ae52cef735','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('d1d6bc9d-ac88-4a0d-bba6-37ac3bac1991','64e020b5-75b4-4843-88ea-88cc26ea8730'),
('d205c6cf-35d0-4eb9-8acc-368462f1443a','22572958-3673-4f3b-8f8d-102f7174391c'),
('d4057686-f493-4082-8bc9-306e2441eedd','1feec28b-fde9-481b-9830-7c8ba5bceafd'),
('d4c7c3b9-088b-4c43-88d2-a67fc476cecf','4ae7107c-abb9-4f20-88fb-bd57e10533e8'),
('d53772d8-4c3a-4490-b9e9-7270172dbf47','ceed04a6-1690-4b2a-bddf-45ec34cbeb28'),
('d6dd78fa-9f49-41a1-b33d-9d2d5e451a69','635bab92-f916-4278-a92e-1f3b3799ab78'),
('d72cb19a-044d-401b-95f9-6b4f2e0a569c','635bab92-f916-4278-a92e-1f3b3799ab78'),
('d84278dd-40b0-4d65-b6f4-b00eaf7dbe70','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('d9ebb25e-cade-456a-bd9b-c59b8961a561','22572958-3673-4f3b-8f8d-102f7174391c'),
('da6ca676-a6f6-4128-a4a8-155b54515502','76a882fb-c81b-4b26-be8e-a819951545ba'),
('e25fb336-9479-46ea-a601-a6f969fe1c8b','76a882fb-c81b-4b26-be8e-a819951545ba'),
('e4c4234b-1722-4224-9468-627ba7e7c404','ceed04a6-1690-4b2a-bddf-45ec34cbeb28'),
('e770846d-19a2-4f9a-ae79-bc632da46fb7','22572958-3673-4f3b-8f8d-102f7174391c'),
('e87e13c1-d765-467c-8ce7-30c71010a0cb','22572958-3673-4f3b-8f8d-102f7174391c'),
('e9c88d3c-68f5-47da-8685-0e156a89643c','ceed04a6-1690-4b2a-bddf-45ec34cbeb28'),
('eb28615a-c3c1-4820-8d73-ed3be9dd2acd','76a882fb-c81b-4b26-be8e-a819951545ba'),
('eb6c002b-3115-420e-b72a-fff4310335c0','76a882fb-c81b-4b26-be8e-a819951545ba'),
('ed3fd39f-2166-4179-b74b-d499016d1b09','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('edb3a165-a8ea-4603-a5dd-d66fb8b34090','22572958-3673-4f3b-8f8d-102f7174391c'),
('eea525a5-eaab-4d49-891d-ffec355035ec','22572958-3673-4f3b-8f8d-102f7174391c'),
('f40e274f-a2d7-4054-8168-7383b11e4ce9','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('f44f5229-1bbb-45c2-90c2-740c57b417ea','64e020b5-75b4-4843-88ea-88cc26ea8730'),
('f665b87a-1fda-422f-9328-026067c57e0a','64e020b5-75b4-4843-88ea-88cc26ea8730'),
('fc1a8e9f-ac95-4b3f-a383-a0716dc11265','d4001bae-d507-4724-b814-1e5d83c394a0'),
('fc3a07a1-e497-434e-b775-02cdf7f1a9ad','4ae7107c-abb9-4f20-88fb-bd57e10533e8'),
('fc66e12c-098a-4d07-899c-fe12eb01177d','64e020b5-75b4-4843-88ea-88cc26ea8730'),
('fd5a4c6a-534e-4cd5-b1ef-6f463ca80de9','22572958-3673-4f3b-8f8d-102f7174391c'),
('fd739db4-4ded-4726-80d0-cb4e4fba441b','2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3'),
('fdea1df5-1b35-48b8-9090-47910187f522','ceed04a6-1690-4b2a-bddf-45ec34cbeb28'),
('ff608a4d-1afd-4a09-9b22-f61ce8b0fb8a','a17c5205-ac56-4408-8176-5b662c818553');
CREATE TEMP TABLE "_snapshot_expected_masters"(id text PRIMARY KEY, doc_hash text NOT NULL) ON COMMIT DROP;
INSERT INTO "_snapshot_expected_masters" VALUES
('015c1c6e-edc2-4517-8c79-fdfa8171a0ed','0b26fe41821bd1ea48d2a770806e1210'),
('02094ffa-ac30-4154-8085-799f25c4c6e6','f8c91ef55708c2a231bea5e76631b77e'),
('0a1f8b43-f806-4452-a423-ac5d1f3c7c92','dee426f805ac9e6fbab75f9b8693cf12'),
('113476a2-7ad8-4983-92c4-4bb0664648fc','b2231cd2fe19a40b73b1915cde1e939c'),
('19a25d43-1525-4e2d-aa8e-e168b33fe629','9500e3b7f02a809be5e59b7b9a370a48'),
('1dac58fc-9f24-4976-88d3-e55cddcf3bbf','9473c92fd66febbbb044279f4798c2f4'),
('1feec28b-fde9-481b-9830-7c8ba5bceafd','0589101bfebb889475f500a26c3cc06a'),
('22572958-3673-4f3b-8f8d-102f7174391c','0ce13a8480079f02181fca6c79959954'),
('251f1b0e-f77d-43b3-895d-a5365eb1cf2c','eec0f4d107d53647341cc4ab9f21b654'),
('2c5ebb6b-24ec-4209-8f82-f16f0fcff134','1adcfbf7680ef10fa8f5acaaefce8f69'),
('2cef3ecf-b24f-4ef4-b55c-7a8f7f17feb3','48440b1009dc3f628bbddf5ee0941590'),
('2da59983-ed25-496c-bef0-bed73924fe9d','8e0366179a5a75a13ad7944be64101e1'),
('33e1955e-ee87-4538-9837-654679e911dd','df83c0cc1461af65fcfa723016e9d5c0'),
('3db5d77d-0414-4667-a9b3-241c2e3e0ea6','6530d0ca7567a7a787cb9ec244c518a0'),
('45aacb2a-9e56-4952-aba3-2df5f8efd411','971d74dd0ac64c0a9d9701ab429cb349'),
('460db28c-8685-4202-9621-b8054fe91783','24273893d5ab93ce526c5d3167ef48ff'),
('4ae7107c-abb9-4f20-88fb-bd57e10533e8','676c0d823a84b119d803c6c4457a9c9b'),
('4e4f5a27-5b1d-4c71-95cf-7fdf2b321b72','09447e25c5d021f94f497f8a5b9869a2'),
('4e8f47fe-96db-4906-80e6-1f791995efc7','e4c628f0507eea0d3119f799efcab04b'),
('5ef97666-84cd-48f8-897e-c4eaadaef3bc','8a96708c898048d5e2422f2e5aa3c2ee'),
('635bab92-f916-4278-a92e-1f3b3799ab78','86f671b8a1b801f404013546392f646a'),
('64e020b5-75b4-4843-88ea-88cc26ea8730','64eccbe016dba61ee9b409c58e828aba'),
('686c11cd-d524-4255-bfa1-aed268fa0dd5','0e70c8743e472c5e31600b99ad01e0c8'),
('6cfd16dd-b481-4569-b9d7-a104438be0d6','6d3adebba0a0e1fb40fedd892cfa3720'),
('6e492c12-f929-4570-aa1a-31dfcb54e2ee','a12ba5b87a52a18904ef1ae6d78b3853'),
('76a882fb-c81b-4b26-be8e-a819951545ba','4c2e677e342751575b2a082ad9c6d19a'),
('7d4ff7e2-7b0b-42ae-bcb6-8b9485062d52','dc33df485e1f446062f27e8184683d2d'),
('80eacfd0-9e02-4a56-838e-3f6c826b2ef8','c93f19fa3a25912b4ccd7ef8010e8d86'),
('82207539-a8d1-4a63-9d4d-0a383f741419','3ef98d819936f65c194f7c09de700cdc'),
('9745558d-05e3-425c-a19e-1090dd29b65f','54b5b4d7a45804845817183f74e39454'),
('9b09ab35-314d-4ab9-bd43-3bf6318270f9','721e40dfde9090c1fd874df082a57697'),
('a17c5205-ac56-4408-8176-5b662c818553','4c63a7b1760bcc23ea1976860bbae53f'),
('a6c3d61a-87ee-465b-a9dd-d7cf548c93cf','e18d794b8950d46157787d3bb1180e5c'),
('ac3fa7ed-e8c5-41eb-9e20-329ecaaa6508','2b73fa7a2a9ecd60e4873b3af8da2802'),
('cc3828cf-db44-4be8-b8e2-84a5616775f7','5d4af39528e7bbf4f97e0327f25c5557'),
('ceed04a6-1690-4b2a-bddf-45ec34cbeb28','e8d22d7633a89b75d982e1d2d8b3f9d0'),
('d0680031-e271-4a54-823f-55a4afd0b8aa','c75bda3a2af78ea2f348505b67cd155e'),
('d4001bae-d507-4724-b814-1e5d83c394a0','ba27b7b7368999efa3606d9d7045eb73'),
('e2d8a475-9d27-495e-bc9b-90fc1debeab1','3cf64ca8dd3aa5ce4898264d2e84ef03'),
('e5f6ea3f-da4c-4c93-9170-3cbde95ec249','8ed989b990b4266e910f5f8541183a9f'),
('e97136ad-cffd-4f97-988f-6b3c58370588','fb1bfd6e9dbec9d1ff7e8bfb7513c38c'),
('ed7b7248-4770-4c2b-90d0-dbfa1bfc9567','38d988d05a8818fccdbc67d7b4551b1b'),
('efaeea37-c258-408e-a6f6-3949309e53bc','e299909325faec0ec9b468d05ac22ffb'),
('f19f9a34-ad4f-48d3-9651-3b211257d460','f23f7f9c535686b01a9e2b933e21d236'),
('f79bfcc2-93ad-41ad-b1ac-55ecea861341','328d3c1b7739880268f9f00b166ac52a'),
('fc2fda8c-2d7c-4542-917e-f5ec066591fa','24a30bdd47831e76647a46bd26eb3afc');
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Chapter" c JOIN "MasterLayout" m ON m.id=c."activeMasterLayoutId" AND m."chapterId"=c.id AND NOT m."isArchived" WHERE c."activeLayoutSnapshot" IS NULL OR c."activeLayoutSnapshot"='null'::jsonb) THEN
    RAISE EXCEPTION 'Missing chapter publication requires separate guarded materialization';
  END IF;
  IF (SELECT enforce FROM "_snapshot_campaign_scope") THEN
    IF EXISTS (SELECT 1 FROM "_snapshot_expected_masters" e LEFT JOIN "MasterLayout" m ON m.id=e.id WHERE m.id IS NULL OR md5(m.document::text)<>e.doc_hash) THEN
      RAISE EXCEPTION 'Campaign master documents changed since preservation attestation';
    END IF;
    IF EXISTS (
      WITH actual AS (SELECT s.id, s."masterLayoutId" AS master_id FROM "SlideDefinition" s JOIN "MasterLayout" m ON m.id=s."masterLayoutId" AND m."chapterId"=s."chapterId" AND NOT m."isArchived")
      SELECT 1 FROM actual a FULL JOIN "_snapshot_expected_direct" e ON e.id=a.id WHERE a.id IS NULL OR e.id IS NULL OR a.master_id<>e.master_id
    ) THEN RAISE EXCEPTION 'Campaign direct selection scope drifted'; END IF;
    IF EXISTS (SELECT 1 FROM "PresentationSlide" WHERE "masterLayoutId" IS NOT NULL) THEN
      RAISE EXCEPTION 'Campaign presentation selection scope drifted';
    END IF;
  END IF;
END $$;

-- 4. Direct valid nonarchived SlideDefinition link snapshot exact MasterLayout.document
UPDATE "SlideDefinition" sd
SET "appliedLayoutSnapshot" = ml."document"
FROM "MasterLayout" ml
WHERE sd."masterLayoutId" = ml.id
  AND sd."chapterId" = ml."chapterId"
  AND ml."isArchived" = false;

-- 5. PresentationSlide direct snapshot exact owned Master document including archived (currentexport dereferencesit)
UPDATE "PresentationSlide" ps
SET "appliedLayoutSnapshot" = ml."document"
FROM "Presentation" p, "MasterLayout" ml
WHERE ps."presentationId" = p.id
  AND ps."masterLayoutId" = ml.id
  AND p."chapterId" = ml."chapterId";

-- 7. Freeze prior implicit named overrides:
--    Candidate matching for definitions with NO valid nonarchived direct override
--    in chapters with a selected chapter source.
CREATE TEMP TABLE "_implicit_candidates" ON COMMIT DROP AS
WITH catalogue(slide_key, template_key) AS (
  VALUES
    ('slide_01_welcome', 'welcome'),
    ('slide_02_national_anthem', 'video'),
    ('slide_03_success_story', 'single_person'),
    ('slide_03a_birthdays', 'multi_person'),
    ('slide_04_president_announcement_1', 'single_person'),
    ('slide_05_title_sponsor', 'single_person'),
    ('slide_05b_title_sponsor_video', 'video'),
    ('slide_06_gold_sponsor', 'multi_person'),
    ('slide_07_silver_sponsors', 'multi_person'),
    ('slide_07a_silver_sponsor_a', 'presenter_card'),
    ('slide_07a_silver_sponsor_a_video', 'video'),
    ('slide_07b_silver_sponsor_b', 'presenter_card'),
    ('slide_07b_silver_sponsor_b_video', 'video'),
    ('slide_07c_silver_sponsor_c', 'presenter_card'),
    ('slide_07c_silver_sponsor_c_video', 'video'),
    ('slide_07d_silver_sponsor_d', 'presenter_card'),
    ('slide_07d_silver_sponsor_d_video', 'video'),
    ('slide_07e_silver_sponsor_e', 'presenter_card'),
    ('slide_07e_silver_sponsor_e_video', 'video'),
    ('slide_07f_silver_sponsor_f', 'presenter_card'),
    ('slide_07f_silver_sponsor_f_video', 'video'),
    ('slide_08_chapter_partners', 'multi_person'),
    ('slide_09_visitor_gifting_partners', 'multi_person'),
    ('slide_10_president_announcement_2', 'single_person'),
    ('slide_11_leadership_team', 'multi_person'),
    ('slide_12_membership_committee', 'multi_person'),
    ('slide_13_leadership_team_2', 'multi_person'),
    ('slide_14_visitor_host_lead', 'multi_person'),
    ('slide_15_visitor_host_members', 'multi_person'),
    ('slide_16_president_announcement_3', 'single_person'),
    ('slide_17_extended_lt', 'multi_person'),
    ('slide_17b_notable_networker', 'single_person'),
    ('slide_17c_phones_on_silent', 'image_slide'),
    ('slide_18_silver_club', 'multi_person'),
    ('slide_18b_gold_club', 'multi_person'),
    ('slide_19_vilfredo_club', 'multi_person'),
    ('slide_20_double_diamond_club', 'multi_person'),
    ('slide_20a_triple_diamond_club', 'multi_person'),
    ('slide_20b_four_diamonds_club', 'multi_person'),
    ('slide_21_green_smiley', 'multi_person'),
    ('slide_21b_5_consecutive_months', 'multi_person'),
    ('slide_21c_one_plus', 'multi_person'),
    ('slide_22_mentor_coordinator', 'multi_person'),
    ('slide_23_mentors', 'multi_person'),
    ('slide_24_president_announcement_4', 'single_person'),
    ('slide_25_title_sponsor_2', 'single_person'),
    ('slide_26_video', 'video'),
    ('slide_27_president_announcement_5', 'single_person'),
    ('slide_28_global_stats', 'stats'),
    ('slide_29_india_stats', 'stats'),
    ('slide_30_avg_value_seat', 'big_value'),
    ('slide_31_ahmedabad_stats', 'person_stats'),
    ('slide_32_purpose_overview', 'image_slide'),
    ('slide_33_core_values', 'core_values'),
    ('slide_34_education_slot', 'education_slot'),
    ('slide_35_networking_education', 'single_person'),
    ('slide_35b_networking_education_slides', 'external_pptx'),
    ('slide_36_president_announcement_6', 'single_person'),
    ('slide_37_champions', 'multi_person'),
    ('slide_38_president_announcement_7', 'single_person'),
    ('slide_39_gold_sponsor_2', 'multi_person'),
    ('slide_40_gold_sponsor_video', 'video'),
    ('slide_41_president_announcement_8', 'single_person'),
    ('slide_42_new_induction_title', 'title_only'),
    ('slide_43_new_induction_member', 'single_person'),
    ('slide_44_code_of_ethics', 'ethics'),
    ('slide_45_weekly_presentation_title', 'title_only'),
    ('slide_46_weekly_presentation', 'weekly_presentation'),
    ('slide_46a_power_slots', 'power_slot'),
    ('slide_47_did_we_skip', 'title_only'),
    ('slide_48_president_announcement_9', 'single_person'),
    ('slide_49_silver_sponsor_announce', 'multi_person'),
    ('slide_49b_silver_sponsor_video', 'video'),
    ('slide_50_visitor_introductions', 'image_slide'),
    ('slide_51_welcome_visitors', 'visitor_welcome'),
    ('slide_52_vp_report_title', 'title_only'),
    ('slide_53_referral_stats', 'stats'),
    ('slide_54_tyfcb_stats', 'stats'),
    ('slide_55_avg_value_referral', 'stats'),
    ('slide_56_avg_3month_referrals', 'stats'),
    ('slide_57_total_visitors', 'stats'),
    ('slide_58_referral_last_month', 'stats'),
    ('slide_59_top5_vacant', 'text_content'),
    ('slide_60_st_report', 'title_only'),
    ('slide_60a_fastest_finger_first', 'single_person'),
    ('slide_61_speaker_rotation', 'speaker_rotation'),
    ('slide_62_feature_presentor_1', 'presenter_card'),
    ('slide_62b_presentation_1', 'external_pptx'),
    ('slide_62c_feature_presentor_2', 'presenter_card'),
    ('slide_62d_presentation_2', 'external_pptx'),
    ('slide_63_launchpad', 'presenter_card'),
    ('slide_63b_launchpad_presentation', 'external_pptx'),
    ('slide_63c_announcement', 'multi_person'),
    ('slide_63d_go_green_announcement', 'multi_person'),
    ('slide_64_president_announcement_10', 'single_person'),
    ('slide_65_i_have', 'i_have'),
    ('slide_66_referrals_testimonials', 'referrals_testimonials'),
    ('slide_66b_power_slot', 'multi_person'),
    ('slide_67_vp_announcement', 'single_person'),
    ('slide_68_president_announcement_11', 'single_person'),
    ('slide_69_welcome_visitors_2', 'visitor_welcome'),
    ('slide_69b_visitor_experience', 'title_only'),
    ('slide_70_st_report_2', 'title_only'),
    ('slide_71_st_renewals', 'renewal_columns'),
    ('slide_72_total_annual_investment', 'investment_card'),
    ('slide_73_inclusions', 'text_content'),
    ('slide_74_total_monthly_investment', 'big_value'),
    ('slide_75_president_announcement_12', 'single_person'),
    ('slide_76_training_announcement', 'multi_person'),
    ('slide_77_training_event_detail', 'image_slide'),
    ('slide_78_event_announcement', 'multi_person'),
    ('slide_79_event_detail', 'image_slide'),
    ('slide_80_symposium_announcement', 'multi_person'),
    ('slide_80b_symposium_announcement_slides', 'external_pptx'),
    ('slide_80c_powerteam_announcement', 'multi_person'),
    ('slide_81_st_announcement', 'single_person'),
    ('slide_82_vp_report_2', 'title_only'),
    ('slide_83_121_this_week', 'stats'),
    ('slide_84_referrals_this_week', 'stats'),
    ('slide_85_tyfcb_this_week', 'stats'),
    ('slide_86_visitors_this_week', 'stats'),
    ('slide_87_membership_this_week', 'stats'),
    ('slide_88_door_prizes', 'image_slide'),
    ('slide_89_dress_to_impress', 'image_slide'),
    ('slide_90_golden_mic', 'image_slide'),
    ('slide_91_president_announcement_13', 'single_person'),
    ('slide_92_positive_quote', 'quote'),
    ('slide_93_thank_you', 'title_only'),
    ('slide_99_blank_template', 'blank'),
    ('slide_traffic_lights_board', 'traffic_lights')
),
eligible_defs AS (
  SELECT
    sd.id,
    sd."chapterId",
    sd."slideKey",
    sd."label",
    sd."masterLayoutId",
    COALESCE(NULLIF(trim(sd."templateKey"), ''), cat.template_key) AS effective_template
  FROM "SlideDefinition" sd
  JOIN "Chapter" c ON sd."chapterId" = c.id
  LEFT JOIN catalogue cat ON cat.slide_key = sd."slideKey"
  WHERE (
    sd."masterLayoutId" IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM "MasterLayout" direct_ml
      WHERE direct_ml.id = sd."masterLayoutId"
        AND direct_ml."chapterId" = sd."chapterId"
        AND direct_ml."isArchived" = false
    )
  )
  AND sd."appliedLayoutSnapshot" IS NULL
  AND (
    (
      (c."pptLayoutOption" IS NULL OR c."pptLayoutOption"::text = 'CUSTOM')
      AND (
        (c."activeLayoutSnapshot" IS NOT NULL AND c."activeLayoutSnapshot" != 'null'::jsonb)
        OR (
          c."activeMasterLayoutId" IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM "MasterLayout" aml
            WHERE aml.id = c."activeMasterLayoutId"
              AND aml."chapterId" = c.id
              AND aml."isArchived" = false
          )
        )
      )
    )
    OR c."pptLayoutOption"::text IN (
      'TRAFFIC_LIGHT_FORMAT',
      'COMPLETE_DASHBOARD',
      'EXECUTIVE_VIEW',
      'MEMBER_VIEW',
      'CHAPTER_SUMMARY'
    )
  )
)
SELECT DISTINCT
  ed.id AS slide_definition_id,
  ml.id AS master_layout_id,
  ml.document AS document
FROM eligible_defs ed
JOIN "MasterLayout" ml ON ml."chapterId" = ed."chapterId" AND ml."isArchived" = false
WHERE (
  (
    ed.effective_template IS NOT NULL
    AND ed.effective_template != ''
    AND (
      LOWER(ml."document"->>'templateKey') = LOWER(ed.effective_template)
      OR LOWER(ml."name") = LOWER(ed.effective_template)
      OR LOWER(ml."name") = LOWER('Default — ' || ed.effective_template)
    )
  )
  OR LOWER(ml."name") = LOWER(ed."slideKey")
  OR LOWER(ml."name") = LOWER('Default — ' || ed."slideKey")
  OR (
    ed."label" IS NOT NULL AND ed."label" != ''
    AND (
      LOWER(ml."name") = LOWER(ed."label")
      OR LOWER(ml."name") = LOWER('Default — ' || ed."label")
    )
  )
);

-- Check: >1 distinct candidate per SlideDefinition MUST RAISE (no orderingguess)
DO $$
DECLARE
  v_ambiguous TEXT;
BEGIN
  SELECT string_agg(slide_definition_id || ' (' || cand_count::text || ' candidates)', '; ')
  INTO v_ambiguous
  FROM (
    SELECT slide_definition_id, COUNT(DISTINCT master_layout_id) AS cand_count
    FROM "_implicit_candidates"
    GROUP BY slide_definition_id
    HAVING COUNT(DISTINCT master_layout_id) > 1
  ) amb;

  IF v_ambiguous IS NOT NULL THEN
    RAISE EXCEPTION 'Ambiguous candidate layouts detected for SlideDefinition(s): %', v_ambiguous;
  END IF;
END $$;

-- The locked candidate set must equal the attested 125 source selections.
DO $$ BEGIN
  IF (SELECT enforce FROM "_snapshot_campaign_scope") AND EXISTS (
    SELECT 1 FROM "_implicit_candidates" a FULL JOIN "_snapshot_expected_implicit" e ON e.id=a.slide_definition_id
    LEFT JOIN "SlideDefinition" s ON s.id=a.slide_definition_id
    WHERE a.slide_definition_id IS NULL OR e.id IS NULL OR a.master_layout_id<>e.master_id OR s."chapterId"<>'199125fb-203f-43b3-bdd9-6dec7ff78a3e'
  ) THEN RAISE EXCEPTION 'Campaign implicit selection scope drifted'; END IF;
END $$;

-- Update unique candidates: copy exact doc to snapshot, coalesce masterLayoutId
UPDATE "SlideDefinition" sd
SET "appliedLayoutSnapshot" = ic.document,
    "masterLayoutId" = COALESCE(sd."masterLayoutId", ic.master_layout_id)
FROM "_implicit_candidates" ic
WHERE sd.id = ic.slide_definition_id;

COMMIT;
