import sqlite3, json
conn = sqlite3.connect('d:/biggcommerce/migration.db')
c = conn.cursor()

# Fix project status and lifecycle: migration job 8 is completed, so project should be COMPLETE
lifecycle = {"1": "COMPLETE", "2": "COMPLETE", "3": "COMPLETE", "4": "COMPLETE", "5": "COMPLETE", "6": "COMPLETE", "7": "COMPLETE", "8": "COMPLETE", "9": "COMPLETE", "10": "COMPLETE"}
c.execute("UPDATE projects SET status = 'COMPLETE', lifecycle_status = ? WHERE id = 1", (json.dumps(lifecycle),))
conn.commit()

# Verify
c.execute("SELECT id, status, lifecycle_status FROM projects WHERE id = 1")
r = c.fetchone()
print("Fixed project:", dict(zip(['id','status','lifecycle_status'], r)))
conn.close()
print("Done!")
