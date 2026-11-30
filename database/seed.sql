-- Escenario local: datos ficticios, una única sede demo y claves funcionales.
-- Las fechas se calculan en Argentina y cada ejecución actualiza, no duplica.
DO $$
DECLARE
    argentina_today DATE := (CURRENT_TIMESTAMP AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;
    demo_password_hash TEXT := '$2b$10$SBBCyYX7n5veJEUe3RBaQeo1apeZRTTe9OjPcCQ.S/Pq0Nj2MEyfS'; -- "123456"
    v_branch_id INTEGER; v_admin_id INTEGER; v_basic_plan_id INTEGER; v_premium_plan_id INTEGER;
    v_instructor_id INTEGER; v_user_id INTEGER; v_class_id INTEGER; v_booking_id INTEGER;
    v_reminder_run_id INTEGER; v_delivery_user_id INTEGER; definition RECORD;
BEGIN
    -- Compatibilidad con el nombre de la sede de versiones anteriores del seed.
    UPDATE branches SET location = 'Sede Demo', size = 'Demo'
     WHERE location = 'Pilar' AND NOT EXISTS (SELECT 1 FROM branches WHERE location = 'Sede Demo');
    INSERT INTO branches (location, size)
    SELECT 'Sede Demo', 'Demo' WHERE NOT EXISTS (SELECT 1 FROM branches WHERE location = 'Sede Demo');
    SELECT branch_id INTO v_branch_id FROM branches WHERE location = 'Sede Demo' ORDER BY branch_id LIMIT 1;

    INSERT INTO administrators (username, password, hierarchy, first_name, last_name, email, phone)
    VALUES ('admin1', demo_password_hash, 'superadmin', 'Admin', 'Demo', 'admin.demo@example.invalid', '111111111')
    ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password, hierarchy = EXCLUDED.hierarchy,
      first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name, email = EXCLUDED.email, phone = EXCLUDED.phone;
    SELECT admin_id INTO v_admin_id FROM administrators WHERE username = 'admin1';

    INSERT INTO plans (plan_type, cost, duration, benefits, class_limit, status, duration_value, duration_unit, includes_premium)
    SELECT 'Básico', 18000, '1 mes', 'Clases estándar y hasta 4 reservas futuras activas', 4, 'active', 1, 'months', FALSE
    WHERE NOT EXISTS (SELECT 1 FROM plans WHERE plan_type = 'Básico');
    UPDATE plans SET cost = 18000, duration = '1 mes', benefits = 'Clases estándar y hasta 4 reservas futuras activas',
      class_limit = 4, status = 'active', duration_value = 1, duration_unit = 'months', includes_premium = FALSE WHERE plan_type = 'Básico';
    INSERT INTO plans (plan_type, cost, duration, benefits, class_limit, status, duration_value, duration_unit, includes_premium)
    SELECT 'Premium', 32000, '1 mes', 'Clases estándar y premium, con reservas futuras sin límite', NULL, 'active', 1, 'months', TRUE
    WHERE NOT EXISTS (SELECT 1 FROM plans WHERE plan_type = 'Premium');
    UPDATE plans SET cost = 32000, duration = '1 mes', benefits = 'Clases estándar y premium, con reservas futuras sin límite',
      class_limit = NULL, status = 'active', duration_value = 1, duration_unit = 'months', includes_premium = TRUE WHERE plan_type = 'Premium';
    SELECT plan_id INTO v_basic_plan_id FROM plans WHERE plan_type = 'Básico' ORDER BY plan_id LIMIT 1;
    SELECT plan_id INTO v_premium_plan_id FROM plans WHERE plan_type = 'Premium' ORDER BY plan_id LIMIT 1;
    UPDATE users SET plan_id = v_basic_plan_id WHERE username = 'juan123' AND plan_id IN (SELECT plan_id FROM plans WHERE plan_type = 'Mensual');
    DELETE FROM plans p WHERE p.plan_type = 'Mensual' AND NOT EXISTS (SELECT 1 FROM users u WHERE u.plan_id = p.plan_id);
    INSERT INTO plan_branch (plan_id, branch_id) VALUES (v_basic_plan_id, v_branch_id), (v_premium_plan_id, v_branch_id) ON CONFLICT DO NOTHING;

    FOR definition IN SELECT * FROM (VALUES
      ('instructor.demo','Sofía','López','Yoga y movilidad','sofia.demo@example.invalid','30111222','08:00','13:00','active'),
      ('instructor.funcional','Valentina','Díaz','Entrenamiento funcional y spinning','valentina.demo@example.invalid','31222333','17:00','21:00','active'),
      ('instructor.pilates','Martín','Suárez','Pilates y rehabilitación funcional','martin.demo@example.invalid','32333444','18:00','21:00','active'),
      ('instructor.inactivo','Lucas','Méndez','Cross training','lucas.demo@example.invalid','33444555','08:00','12:00','inactive')
    ) AS d(username, first_name, last_name, specialty, email, dni, available_from, available_to, status) LOOP
      INSERT INTO instructors (username,password,specialty,email,first_name,last_name,dni,branch_id,available_from,available_to,status)
      VALUES (definition.username,demo_password_hash,definition.specialty,definition.email,definition.first_name,definition.last_name,
        definition.dni,v_branch_id,definition.available_from::time,definition.available_to::time,definition.status)
      ON CONFLICT (username) DO UPDATE SET password=EXCLUDED.password,specialty=EXCLUDED.specialty,email=EXCLUDED.email,
        first_name=EXCLUDED.first_name,last_name=EXCLUDED.last_name,dni=EXCLUDED.dni,branch_id=EXCLUDED.branch_id,
        available_from=EXCLUDED.available_from,available_to=EXCLUDED.available_to,status=EXCLUDED.status;
    END LOOP;

    FOR definition IN SELECT * FROM (VALUES
      ('socio.sin-plan',NULL::text,'Sofía','Sin Plan','40111001','sin.plan@example.invalid',NULL::integer),
      ('socio.activo','premium','Paula','Activa','40111002','activa@example.invalid',30),
      ('socio.por-vencer','basic','Bruno','Por Vencer','40111003','por.vencer@example.invalid',3),
      ('socio.vencido','basic','Elena','Vencida','40111004','vencido@example.invalid',-2),
      ('socio.historia1','premium','Tomás','Historia','40111005','historia1@example.invalid',20),
      ('socio.historia2','premium','Camila','Historia','40111006','historia2@example.invalid',20),
      ('socio.historia3','premium','Diego','Historia','40111007','historia3@example.invalid',20),
      ('socio.historia4','premium','Julia','Historia','40111008','historia4@example.invalid',20)
    ) AS d(username,plan_code,first_name,last_name,dni,email,expiration_days) LOOP
      INSERT INTO users (branch_id,plan_id,username,password,dni,first_name,last_name,email,phone,birth_date,user_status,plan_expiration_date)
      VALUES (v_branch_id,CASE definition.plan_code WHEN 'basic' THEN v_basic_plan_id WHEN 'premium' THEN v_premium_plan_id ELSE NULL END,
        definition.username,demo_password_hash,definition.dni,definition.first_name,definition.last_name,definition.email,
        '11111111' || RIGHT(definition.dni,1),'1992-03-15','active',CASE WHEN definition.expiration_days IS NULL THEN NULL
          ELSE ((argentina_today + definition.expiration_days)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires') END)
      ON CONFLICT (username) DO UPDATE SET branch_id=EXCLUDED.branch_id,plan_id=EXCLUDED.plan_id,password=EXCLUDED.password,
        dni=EXCLUDED.dni,first_name=EXCLUDED.first_name,last_name=EXCLUDED.last_name,email=EXCLUDED.email,phone=EXCLUDED.phone,
        user_status=EXCLUDED.user_status,plan_expiration_date=EXCLUDED.plan_expiration_date;
    END LOOP;

    FOR definition IN SELECT unnest(ARRAY['socio.activo','socio.historia1','socio.historia2','socio.historia3','socio.historia4']) AS username LOOP
      SELECT u.user_id INTO v_user_id FROM users u WHERE u.username = definition.username;
      UPDATE medical_certificates SET file_name='apto-demo.pdf',mime_type='application/pdf',file_data='demo'::bytea,
        status='approved',rejection_reason=NULL,reviewed_at=CURRENT_TIMESTAMP,reviewed_by=v_admin_id
      WHERE medical_certificates.user_id = v_user_id AND status IN ('pending','approved');
      IF NOT FOUND THEN INSERT INTO medical_certificates (user_id,file_name,mime_type,file_data,status,reviewed_at,reviewed_by)
        VALUES (v_user_id,'apto-demo.pdf','application/pdf','demo'::bytea,'approved',CURRENT_TIMESTAMP,v_admin_id); END IF;
    END LOOP;

    -- Las primeras tres instancias forman una serie semanal; el nombre estable evita duplicados al recalcular fechas.
    FOR definition IN SELECT * FROM (VALUES
      ('instructor.demo','Yoga Integral · serie demo 1',12,'09:00','10:00',2,'active',FALSE),
      ('instructor.demo','Yoga Integral · serie demo 2',12,'09:00','10:00',9,'active',FALSE),
      ('instructor.demo','Yoga Integral · serie demo 3',12,'09:00','10:00',16,'scheduled',FALSE),
      ('instructor.funcional','Entrenamiento Funcional demo',10,'18:00','19:00',3,'active',FALSE),
      ('instructor.pilates','Pilates Mat demo',8,'19:00','20:00',4,'active',FALSE),
      ('instructor.funcional','Spinning Premium demo · completo',4,'19:00','20:00',5,'active',TRUE),
      ('instructor.demo','Yoga Integral · histórico demo',12,'09:00','10:00',-7,'active',FALSE),
      ('instructor.funcional','Funcional · histórico demo',10,'18:00','19:00',-3,'active',FALSE),
      ('instructor.inactivo','Cross Training · instructor inactivo',8,'10:00','11:00',6,'scheduled',FALSE)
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
      ('socio.activo','Yoga Integral · serie demo 1'),
      ('socio.historia1','Spinning Premium demo · completo'),('socio.historia2','Spinning Premium demo · completo'),
      ('socio.historia3','Spinning Premium demo · completo'),('socio.historia4','Spinning Premium demo · completo'),
      ('socio.historia1','Yoga Integral · histórico demo'),('socio.historia2','Yoga Integral · histórico demo'),
      ('socio.historia3','Funcional · histórico demo'),('socio.historia4','Funcional · histórico demo')
    ) AS d(username,class_name) LOOP
      SELECT u.user_id INTO v_user_id FROM users u WHERE u.username = definition.username;
      SELECT c.class_id INTO v_class_id FROM classes c WHERE c.class_name = definition.class_name ORDER BY c.class_id LIMIT 1;
      SELECT b.booking_id INTO v_booking_id FROM bookings b WHERE b.user_id = v_user_id AND b.class_id = v_class_id ORDER BY b.booking_id LIMIT 1;
      IF v_booking_id IS NULL THEN INSERT INTO bookings (user_id,class_id,status) VALUES (v_user_id,v_class_id,'confirmed');
      ELSE UPDATE bookings SET status='confirmed',cancellation_reason=NULL WHERE bookings.booking_id=v_booking_id; END IF;
    END LOOP;

    FOR definition IN SELECT * FROM (VALUES
      ('socio.historia1','Yoga Integral · histórico demo','present','Asistencia confirmada','instructor'),
      ('socio.historia2','Yoga Integral · histórico demo','late','Llegó unos minutos tarde','instructor'),
      ('socio.historia3','Funcional · histórico demo','absent','Ausencia registrada','admin'),
      ('socio.historia4','Funcional · histórico demo','excused','Justificación cargada','admin')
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
      ('socio.activo','premium',32000::numeric,'demo-mp-approved-active','demo-payment-active',30),
      ('socio.vencido','basic',18000::numeric,'demo-mp-approved-expired','demo-payment-expired',-2)
    ) AS d(username,plan_code,amount,mp_payment_id,external_reference,expiration_days) LOOP
      SELECT users.user_id INTO v_user_id FROM users WHERE username=definition.username;
      UPDATE payments SET user_id=v_user_id,plan_id=CASE definition.plan_code WHEN 'premium' THEN v_premium_plan_id ELSE v_basic_plan_id END,
        amount=definition.amount,payment_date=CURRENT_TIMESTAMP - INTERVAL '5 days',
        expiry_date=((argentina_today + definition.expiration_days)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'),
        payment_status='approved',payment_method='mercadopago_sandbox',mp_payment_id=definition.mp_payment_id,
        preference_id='demo-preference-' || definition.username,status_detail='approved',currency='ARS',
        approved_at=CURRENT_TIMESTAMP - INTERVAL '5 days',processed_at=CURRENT_TIMESTAMP - INTERVAL '5 days'
      WHERE external_reference=definition.external_reference;
      IF NOT FOUND THEN INSERT INTO payments (user_id,plan_id,amount,payment_date,expiry_date,payment_status,payment_method,mp_payment_id,preference_id,external_reference,status_detail,currency,approved_at,processed_at)
        VALUES (v_user_id,CASE definition.plan_code WHEN 'premium' THEN v_premium_plan_id ELSE v_basic_plan_id END,definition.amount,CURRENT_TIMESTAMP - INTERVAL '5 days',
          ((argentina_today + definition.expiration_days)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'),'approved','mercadopago_sandbox',definition.mp_payment_id,
          'demo-preference-' || definition.username,definition.external_reference,'approved','ARS',CURRENT_TIMESTAMP - INTERVAL '5 days',CURRENT_TIMESTAMP - INTERVAL '5 days'); END IF;
    END LOOP;

    -- Dos corridas de recordatorios visibles, sin generar envíos reales.
    FOR definition IN SELECT * FROM (VALUES
      ('socio.por-vencer','sent','manual',3),('socio.vencido','failed','scheduled',-2)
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

    UPDATE notifications SET message='Tu plan Básico vence pronto. Esta notificación es parte del escenario demo.',is_read=FALSE,priority='high'
    WHERE user_id=(SELECT user_id FROM users WHERE username='socio.por-vencer') AND notification_type='membership_expiration';
    IF NOT FOUND THEN INSERT INTO notifications (user_id,notification_type,message,is_read,priority)
      SELECT user_id,'membership_expiration','Tu plan Básico vence pronto. Esta notificación es parte del escenario demo.',FALSE,'high' FROM users WHERE username='socio.por-vencer'; END IF;
END $$;
