import sqlite3
conn = sqlite3.connect('d:/biggcommerce/migration.db')
c = conn.cursor()
c.execute("SELECT id, status, lifecycle_status, selected_modules FROM projects")
for r in c.fetchall():
    print("Project:", dict(zip(['id','status','lifecycle_status','selected_modules'], r)))
c.execute("SELECT id, project_id, status, started_at, completed_at FROM migration_jobs ORDER BY id DESC LIMIT 5")
for r in c.fetchall():
    print("Job:", dict(zip(['id','project_id','status','started_at','completed_at'], r)))
conn.close()
