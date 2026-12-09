-- Profil kapağı: profilde gösterilen dünyalardan birinin kısa davet kodu. Boşsa otomatik
-- (açık dünya, yoksa kapağı olan ilk dünya).
alter table accounts add column profile_cover text;
