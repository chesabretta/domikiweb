-- Код для входа: общий у домика, а у отдельной брони может быть свой
ALTER TABLE houses ADD COLUMN door_code TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN door_code TEXT NOT NULL DEFAULT '';
