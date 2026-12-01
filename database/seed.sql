-- Escenario local: datos ficticios, una única sede demo y claves funcionales.
-- Las fechas se calculan en Argentina y cada ejecución actualiza, no duplica.
DO $$
DECLARE
    argentina_today DATE := (CURRENT_TIMESTAMP AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
    demo_password_hash TEXT := '$2b$10$SBBCyYX7n5veJEUe3RBaQeo1apeZRTTe9OjPcCQ.S/Pq0Nj2MEyfS'; -- "123456"
    v_branch_id INTEGER; v_admin_id INTEGER; v_basic_plan_id INTEGER; v_plus_plan_id INTEGER; v_premium_plan_id INTEGER; v_trial_plan_id INTEGER;
    v_instructor_id INTEGER; v_user_id INTEGER; v_class_id INTEGER; v_booking_id INTEGER;
    v_reminder_run_id INTEGER; v_delivery_user_id INTEGER; definition RECORD;
BEGIN
    -- Compatibilidad con los nombres de sede de versiones anteriores del seed.
    UPDATE branches SET location = 'Sede Central', size = 'Sede principal'
     WHERE location IN ('Pilar', 'Sede Demo', 'Centro Activo') AND NOT EXISTS (SELECT 1 FROM branches WHERE location = 'Sede Central');
    INSERT INTO branches (location, size)
    SELECT 'Sede Central', 'Sede principal' WHERE NOT EXISTS (SELECT 1 FROM branches WHERE location = 'Sede Central');
    SELECT branch_id INTO v_branch_id FROM branches WHERE location = 'Sede Central' ORDER BY branch_id LIMIT 1;

    INSERT INTO administrators (username, password, hierarchy, first_name, last_name, email, phone)
    VALUES ('mariana.gomez', demo_password_hash, 'superadmin', 'Mariana', 'Gómez', 'mariana.gomez@gymmanager.test', '111111111')
    ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password, hierarchy = EXCLUDED.hierarchy,
      first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name, email = EXCLUDED.email, phone = EXCLUDED.phone;
    SELECT admin_id INTO v_admin_id FROM administrators WHERE username = 'mariana.gomez';

    INSERT INTO plans (plan_type, cost, duration, benefits, class_limit, status, duration_value, duration_unit, includes_premium, premium_monthly_limit)
    SELECT 'Básico', 18000, '1 mes', 'Clases estándar y hasta 4 reservas futuras activas', 4, 'active', 1, 'months', FALSE, NULL
    WHERE NOT EXISTS (SELECT 1 FROM plans WHERE plan_type = 'Básico');
    UPDATE plans SET cost = 18000, duration = '1 mes', benefits = 'Clases estándar y hasta 4 reservas futuras activas',
      class_limit = 4, status = 'active', duration_value = 1, duration_unit = 'months', includes_premium = FALSE, premium_monthly_limit = NULL WHERE plan_type = 'Básico';
    INSERT INTO plans (plan_type, cost, duration, benefits, class_limit, status, duration_value, duration_unit, includes_premium, premium_monthly_limit)
    SELECT 'Plus', 26000, '1 mes', 'Clases estándar sin límite y hasta 5 clases premium por mes', NULL, 'active', 1, 'months', TRUE, 5
    WHERE NOT EXISTS (SELECT 1 FROM plans WHERE plan_type = 'Plus');
    UPDATE plans SET cost = 26000, duration = '1 mes', benefits = 'Clases estándar sin límite y hasta 5 clases premium por mes',
      class_limit = NULL, status = 'active', duration_value = 1, duration_unit = 'months', includes_premium = TRUE, premium_monthly_limit = 5 WHERE plan_type = 'Plus';
    INSERT INTO plans (plan_type, cost, duration, benefits, class_limit, status, duration_value, duration_unit, includes_premium, premium_monthly_limit)
    SELECT 'Premium', 32000, '1 mes', 'Clases estándar y premium, con reservas futuras sin límite', NULL, 'active', 1, 'months', TRUE, NULL
    WHERE NOT EXISTS (SELECT 1 FROM plans WHERE plan_type = 'Premium');
    UPDATE plans SET cost = 32000, duration = '1 mes', benefits = 'Clases estándar y premium, con reservas futuras sin límite',
      class_limit = NULL, status = 'active', duration_value = 1, duration_unit = 'months', includes_premium = TRUE, premium_monthly_limit = NULL WHERE plan_type = 'Premium';
    INSERT INTO plans (plan_type, cost, duration, benefits, class_limit, status, duration_value, duration_unit, includes_premium, premium_monthly_limit, is_trial)
    SELECT 'Día de prueba', 0, '1 día', 'Acceso de prueba para validar el circuito de alta y correos', 1, 'active', 1, 'days', FALSE, NULL, TRUE
    WHERE NOT EXISTS (SELECT 1 FROM plans WHERE plan_type = 'Día de prueba');
    UPDATE plans SET cost = 0, duration = '1 día', benefits = 'Acceso de prueba para validar el circuito de alta y correos', class_limit = 1,
      status = 'active', duration_value = 1, duration_unit = 'days', includes_premium = FALSE, premium_monthly_limit = NULL, is_trial = TRUE WHERE plan_type = 'Día de prueba';
    SELECT plan_id INTO v_basic_plan_id FROM plans WHERE plan_type = 'Básico' ORDER BY plan_id LIMIT 1;
    SELECT plan_id INTO v_plus_plan_id FROM plans WHERE plan_type = 'Plus' ORDER BY plan_id LIMIT 1;
    SELECT plan_id INTO v_premium_plan_id FROM plans WHERE plan_type = 'Premium' ORDER BY plan_id LIMIT 1;
    SELECT plan_id INTO v_trial_plan_id FROM plans WHERE plan_type = 'Día de prueba' ORDER BY plan_id LIMIT 1;
    UPDATE users SET plan_id = v_basic_plan_id WHERE username = 'juan123' AND plan_id IN (SELECT plan_id FROM plans WHERE plan_type = 'Mensual');
    UPDATE users SET plan_id = v_basic_plan_id WHERE plan_id IN (SELECT plan_id FROM plans WHERE plan_type IN ('Mensual', 'Demo mensual'));
    UPDATE payments SET plan_id = v_basic_plan_id WHERE plan_id IN (SELECT plan_id FROM plans WHERE plan_type IN ('Mensual', 'Demo mensual'));
    DELETE FROM plans WHERE plan_type IN ('Mensual', 'Demo mensual');
    INSERT INTO plan_branch (plan_id, branch_id) VALUES (v_basic_plan_id, v_branch_id), (v_plus_plan_id, v_branch_id), (v_premium_plan_id, v_branch_id), (v_trial_plan_id, v_branch_id) ON CONFLICT DO NOTHING;

    FOR definition IN SELECT * FROM (VALUES
      ('sofia.romero','Sofía','Romero','Yoga y movilidad','sofia.romero@gymmanager.test','30111222','08:00','13:00','active'),
      ('valentina.diaz','Valentina','Díaz','Entrenamiento funcional y spinning','valentina.diaz@gymmanager.test','31222333','17:00','21:00','active'),
      ('martin.suarez','Martín','Suárez','Pilates y rehabilitación funcional','martin.suarez@gymmanager.test','32333444','18:00','21:00','active'),
      ('lucas.mendez','Lucas','Méndez','Cross training','lucas.mendez@gymmanager.test','33444555','08:00','12:00','inactive')
    ) AS d(username, first_name, last_name, specialty, email, dni, available_from, available_to, status) LOOP
      INSERT INTO instructors (username,password,specialty,email,first_name,last_name,dni,branch_id,available_from,available_to,status)
      VALUES (definition.username,demo_password_hash,definition.specialty,definition.email,definition.first_name,definition.last_name,
        definition.dni,v_branch_id,definition.available_from::time,definition.available_to::time,definition.status)
      ON CONFLICT (username) DO UPDATE SET password=EXCLUDED.password,specialty=EXCLUDED.specialty,email=EXCLUDED.email,
        first_name=EXCLUDED.first_name,last_name=EXCLUDED.last_name,dni=EXCLUDED.dni,branch_id=EXCLUDED.branch_id,
        available_from=EXCLUDED.available_from,available_to=EXCLUDED.available_to,status=EXCLUDED.status;
    END LOOP;

    FOR definition IN SELECT * FROM (VALUES
      ('lucas.perez',NULL::text,'Lucas','Pérez','40111001','lucas.perez@gymmanager.test',NULL::integer),
      ('valentina.rojas','plus','Valentina','Rojas','40111002','valentina.rojas@gymmanager.test',30),
      ('bruno.silva','basic','Bruno','Silva','40111003','bruno.silva@gymmanager.test',1),
      ('elena.torres','basic','Elena','Torres','40111004','elena.torres@gymmanager.test',-2),
      ('tomas.herrera','premium','Tomás','Herrera','40111005','tomas.herrera@gymmanager.test',20),
      ('camila.vega','premium','Camila','Vega','40111006','camila.vega@gymmanager.test',20),
      ('diego.fuentes','premium','Diego','Fuentes','40111007','diego.fuentes@gymmanager.test',20),
      ('julia.castro','premium','Julia','Castro','40111008','julia.castro@gymmanager.test',20)
    ) AS d(username,plan_code,first_name,last_name,dni,email,expiration_days) LOOP
      INSERT INTO users (branch_id,plan_id,username,password,dni,first_name,last_name,email,phone,birth_date,user_status,plan_expiration_date)
      VALUES (v_branch_id,CASE definition.plan_code WHEN 'basic' THEN v_basic_plan_id WHEN 'plus' THEN v_plus_plan_id WHEN 'premium' THEN v_premium_plan_id ELSE NULL END,
        definition.username,demo_password_hash,definition.dni,definition.first_name,definition.last_name,definition.email,
        '11111111' || RIGHT(definition.dni,1),'1992-03-15','active',CASE WHEN definition.expiration_days IS NULL THEN NULL
          ELSE ((argentina_today + definition.expiration_days)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires') END)
      ON CONFLICT (username) DO UPDATE SET branch_id=EXCLUDED.branch_id,plan_id=EXCLUDED.plan_id,password=EXCLUDED.password,
        dni=EXCLUDED.dni,first_name=EXCLUDED.first_name,last_name=EXCLUDED.last_name,email=EXCLUDED.email,phone=EXCLUDED.phone,
        user_status=EXCLUDED.user_status,plan_expiration_date=EXCLUDED.plan_expiration_date;
    END LOOP;

    FOR definition IN SELECT unnest(ARRAY['valentina.rojas','tomas.herrera','camila.vega','diego.fuentes','julia.castro']) AS username LOOP
      SELECT u.user_id INTO v_user_id FROM users u WHERE u.username = definition.username;
      UPDATE medical_certificates SET file_name='apto-demo.pdf',mime_type='application/pdf',file_data='demo'::bytea,
        status='approved',rejection_reason=NULL,reviewed_at=CURRENT_TIMESTAMP,reviewed_by=v_admin_id
      WHERE medical_certificates.user_id = v_user_id AND status IN ('pending','approved');
      IF NOT FOUND THEN INSERT INTO medical_certificates (user_id,file_name,mime_type,file_data,status,reviewed_at,reviewed_by)
        VALUES (v_user_id,'apto-demo.pdf','application/pdf','demo'::bytea,'approved',CURRENT_TIMESTAMP,v_admin_id); END IF;
    END LOOP;

    -- Las primeras tres instancias forman una serie semanal; el nombre estable evita duplicados al recalcular fechas.
    FOR definition IN SELECT * FROM (VALUES
      ('sofia.romero','Yoga Integral - Lunes',12,'09:00','10:00',2,'active',FALSE),
      ('sofia.romero','Yoga Integral - Lunes siguiente',12,'09:00','10:00',9,'active',FALSE),
      ('sofia.romero','Yoga Integral - Lunes siguiente 2',12,'09:00','10:00',16,'scheduled',FALSE),
      ('valentina.diaz','Entrenamiento Funcional',10,'18:00','19:00',3,'active',FALSE),
      ('martin.suarez','Pilates Mat',8,'19:00','20:00',4,'active',FALSE),
      ('valentina.diaz','Spinning Premium',4,'19:00','20:00',5,'active',TRUE),
      ('sofia.romero','Yoga Integral - historial',12,'09:00','10:00',-7,'active',FALSE),
      ('valentina.diaz','Entrenamiento Funcional - historial',10,'18:00','19:00',-3,'active',FALSE),
      ('lucas.mendez','Cross Training',8,'10:00','11:00',6,'scheduled',FALSE)
    ) AS d(instructor_username,class_name,capacity,start_time,end_time,days_from_today,status,is_premium) LOOP
      SELECT i.instructor_id INTO v_instructor_id FROM instructors i WHERE i.username = definition.instructor_username;
      SELECT c.class_id INTO v_class_id FROM classes c WHERE c.instructor_id = v_instructor_id AND c.class_name = definition.class_name ORDER BY c.class_id LIMIT 1;
      IF v_class_id IS NULL THEN INSERT INTO classes (instructor_id,branch_id,class_name,capacity,start_time,end_time,class_date,status,is_premium)
        VALUES (v_instructor_id,v_branch_id,definition.class_name,definition.capacity,definition.start_time::time,definition.end_time::time,
          argentina_today + definition.days_from_today,definition.status,definition.is_premium);
      ELSE UPDATE classes SET branch_id=v_branch_id,capacity=definition.capacity,start_time=definition.start_time::time,end_time=definition.end_time::time,
        class_date=argentina_today + definition.days_from_today,status=definition.status,is_premium=definition.is_premium WHERE classes.class_id = v_class_id; END IF;
    END LOOP;

    FOR definition IN SELECT * FROM (VALUES
      ('valentina.rojas','Yoga Integral - Lunes'),
      ('tomas.herrera','Spinning Premium'),('camila.vega','Spinning Premium'),
      ('diego.fuentes','Spinning Premium'),('julia.castro','Spinning Premium'),
      ('tomas.herrera','Yoga Integral - historial'),('camila.vega','Yoga Integral - historial'),
      ('diego.fuentes','Entrenamiento Funcional - historial'),('julia.castro','Entrenamiento Funcional - historial')
    ) AS d(username,class_name) LOOP
      SELECT u.user_id INTO v_user_id FROM users u WHERE u.username = definition.username;
      SELECT c.class_id INTO v_class_id FROM classes c WHERE c.class_name = definition.class_name ORDER BY c.class_id LIMIT 1;
      SELECT b.booking_id INTO v_booking_id FROM bookings b WHERE b.user_id = v_user_id AND b.class_id = v_class_id ORDER BY b.booking_id LIMIT 1;
      IF v_booking_id IS NULL THEN INSERT INTO bookings (user_id,class_id,status) VALUES (v_user_id,v_class_id,'confirmed');
      ELSE UPDATE bookings SET status='confirmed',cancellation_reason=NULL WHERE bookings.booking_id=v_booking_id; END IF;
    END LOOP;

    FOR definition IN SELECT * FROM (VALUES
      ('tomas.herrera','Yoga Integral - historial','present','Asistencia confirmada','instructor'),
      ('camila.vega','Yoga Integral - historial','late','Llegó unos minutos tarde','instructor'),
      ('diego.fuentes','Entrenamiento Funcional - historial','absent','Ausencia registrada','admin'),
      ('julia.castro','Entrenamiento Funcional - historial','excused','Justificación cargada','admin')
    ) AS d(username,class_name,status,notes,marked_by) LOOP
      SELECT u.user_id INTO v_user_id FROM users u WHERE u.username=definition.username;
      SELECT c.class_id,c.instructor_id INTO v_class_id,v_instructor_id FROM classes c WHERE c.class_name=definition.class_name ORDER BY c.class_id LIMIT 1;
      SELECT b.booking_id INTO v_booking_id FROM bookings b WHERE b.user_id=v_user_id AND b.class_id=v_class_id ORDER BY b.booking_id LIMIT 1;
      INSERT INTO attendance (booking_id,class_id,check_in_time,status,marked_by_admin,marked_by_instructor,notes)
      VALUES (v_booking_id,v_class_id,CASE WHEN definition.status IN ('present','late') THEN CURRENT_TIMESTAMP - INTERVAL '3 days' ELSE NULL END,
        definition.status,CASE WHEN definition.marked_by='admin' THEN v_admin_id ELSE NULL END,
        CASE WHEN definition.marked_by='instructor' THEN v_instructor_id ELSE NULL END,definition.notes)
      ON CONFLICT (booking_id) DO UPDATE SET check_in_time=EXCLUDED.check_in_time,status=EXCLUDED.status,
        marked_by_admin=EXCLUDED.marked_by_admin,marked_by_instructor=EXCLUDED.marked_by_instructor,notes=EXCLUDED.notes;
    END LOOP;

    FOR definition IN SELECT * FROM (VALUES
      ('valentina.rojas','plus',26000::numeric,'sandbox-approved-active','seed-payment-active',30),
      ('elena.torres','basic',18000::numeric,'sandbox-approved-expired','seed-payment-expired',-2)
    ) AS d(username,plan_code,amount,mp_payment_id,external_reference,expiration_days) LOOP
      SELECT users.user_id INTO v_user_id FROM users WHERE username=definition.username;
      UPDATE payments SET user_id=v_user_id,plan_id=CASE definition.plan_code WHEN 'premium' THEN v_premium_plan_id WHEN 'plus' THEN v_plus_plan_id ELSE v_basic_plan_id END,
        amount=definition.amount,payment_date=CURRENT_TIMESTAMP - INTERVAL '5 days',
        expiry_date=((argentina_today + definition.expiration_days)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'),
        payment_status='approved',payment_method='mercadopago_sandbox',mp_payment_id=definition.mp_payment_id,
        preference_id='demo-preference-' || definition.username,status_detail='approved',currency='ARS',
        approved_at=CURRENT_TIMESTAMP - INTERVAL '5 days',processed_at=CURRENT_TIMESTAMP - INTERVAL '5 days'
      WHERE external_reference=definition.external_reference;
      IF NOT FOUND THEN INSERT INTO payments (user_id,plan_id,amount,payment_date,expiry_date,payment_status,payment_method,mp_payment_id,preference_id,external_reference,status_detail,currency,approved_at,processed_at)
        VALUES (v_user_id,CASE definition.plan_code WHEN 'premium' THEN v_premium_plan_id WHEN 'plus' THEN v_plus_plan_id ELSE v_basic_plan_id END,definition.amount,CURRENT_TIMESTAMP - INTERVAL '5 days',
          ((argentina_today + definition.expiration_days)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'),'approved','mercadopago_sandbox',definition.mp_payment_id,
          'demo-preference-' || definition.username,definition.external_reference,'approved','ARS',CURRENT_TIMESTAMP - INTERVAL '5 days',CURRENT_TIMESTAMP - INTERVAL '5 days'); END IF;
    END LOOP;

    -- Dos corridas de recordatorios visibles, sin generar envíos reales.
    FOR definition IN SELECT * FROM (VALUES
      ('bruno.silva','sent','manual',1),('elena.torres','failed','scheduled',-2)
    ) AS d(username,delivery_status,trigger,expiration_days) LOOP
      SELECT users.user_id INTO v_delivery_user_id FROM users WHERE username=definition.username;
      SELECT r.notification_run_id INTO v_reminder_run_id FROM membership_notification_runs r JOIN membership_notification_deliveries d ON d.notification_run_id=r.notification_run_id
      WHERE d.user_id=v_delivery_user_id AND d.notification_type='membership_expiration' ORDER BY r.notification_run_id LIMIT 1;
      IF v_reminder_run_id IS NULL THEN INSERT INTO membership_notification_runs (notification_type,target_expiration_at,trigger,status,processed_count,sent_count,failed_count,skipped_count,started_at,completed_at)
        VALUES ('membership_expiration',((argentina_today + definition.expiration_days)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'),definition.trigger,'completed',1,
          CASE WHEN definition.delivery_status='sent' THEN 1 ELSE 0 END,CASE WHEN definition.delivery_status='failed' THEN 1 ELSE 0 END,0,CURRENT_TIMESTAMP - INTERVAL '1 day',CURRENT_TIMESTAMP - INTERVAL '1 day') RETURNING notification_run_id INTO v_reminder_run_id;
      ELSE UPDATE membership_notification_runs SET target_expiration_at=((argentina_today + definition.expiration_days)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'),
        trigger=definition.trigger,status='completed',processed_count=1,sent_count=CASE WHEN definition.delivery_status='sent' THEN 1 ELSE 0 END,
        failed_count=CASE WHEN definition.delivery_status='failed' THEN 1 ELSE 0 END,skipped_count=0,error_message=NULL,completed_at=CURRENT_TIMESTAMP - INTERVAL '1 day' WHERE membership_notification_runs.notification_run_id=v_reminder_run_id; END IF;
      UPDATE membership_notification_deliveries SET notification_run_id=v_reminder_run_id,
        expiration_at=((argentina_today + definition.expiration_days)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'),delivery_status=definition.delivery_status,
        error_message=CASE WHEN definition.delivery_status='failed' THEN 'Error de entrega demo' ELSE NULL END,completed_at=CURRENT_TIMESTAMP - INTERVAL '1 day'
      WHERE membership_notification_deliveries.user_id=v_delivery_user_id AND notification_type='membership_expiration';
      IF NOT FOUND THEN INSERT INTO membership_notification_deliveries (notification_run_id,user_id,notification_type,expiration_at,delivery_status,error_message,completed_at)
        VALUES (v_reminder_run_id,v_delivery_user_id,'membership_expiration',((argentina_today + definition.expiration_days)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'),definition.delivery_status,
          CASE WHEN definition.delivery_status='failed' THEN 'Error de entrega demo' ELSE NULL END,CURRENT_TIMESTAMP - INTERVAL '1 day'); END IF;
    END LOOP;

    UPDATE notifications SET message='Tu plan Básico vence pronto. Renovalo para seguir reservando clases.',is_read=FALSE,priority='high'
    WHERE user_id=(SELECT user_id FROM users WHERE username='bruno.silva') AND notification_type='membership_expiration';
    IF NOT FOUND THEN INSERT INTO notifications (user_id,notification_type,message,is_read,priority)
      SELECT user_id,'membership_expiration','Tu plan Básico vence pronto. Renovalo para seguir reservando clases.',FALSE,'high' FROM users WHERE username='bruno.silva'; END IF;
END $$;
