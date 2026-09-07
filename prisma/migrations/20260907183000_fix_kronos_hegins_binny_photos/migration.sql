-- Point Kronos Hegins/Binny at real member photos (replace TEST PHOTO / Doraemon URLs).
UPDATE "MemberProfile"
SET "memberPhotoUrl" = '/uploads/members/133d2dd0-c57b-46e5-9dfa-59978a249a3d.jpg',
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "memberId" = '133d2dd0-c57b-46e5-9dfa-59978a249a3d';

UPDATE "MemberProfile"
SET "displayFirstName" = 'Binny',
    "displayLastName" = 'Chauhan',
    "memberPhotoUrl" = '/uploads/members/c00323af-9b1b-46ae-88d7-661a8382657c.jpg',
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "memberId" = 'c00323af-9b1b-46ae-88d7-661a8382657c';
