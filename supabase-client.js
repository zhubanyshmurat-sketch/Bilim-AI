// Конфигурация Supabase (из запроса пользователя)
const SUPABASE_URL = 'https://hxcsvlzeyoazwrntwsws.supabase.co';
const SUPABASE_KEY = 'sb_publishable_6CsEUhrHI9SzC6M1GocfvQ_gX85Ptvq';

// Инициализация клиента Supabase
const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const SupabaseAPI = {
  // =============================================
  // STORAGE & FILES
  // =============================================
  async uploadFile(bucket, path, file) {
    try {
      const { data, error } = await supabase.storage.from(bucket).upload(path, file, {
        cacheControl: '3600',
        upsert: true
      });
      if (error) throw error;
      const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(data.path);
      return urlData.publicUrl;
    } catch (e) {
      console.error('uploadFile error:', e);
      return null;
    }
  },

  // =============================================
  // AUTH & USERS ENHANCEMENTS
  // =============================================
  async registerUser(userData) {
    try {
      const { data, error } = await supabase.from('users').insert([{
        name: userData.name,
        email: userData.email,
        password: userData.password,
        role: userData.role,
        class_id: userData.class_id || null,
        coins: 100
      }]).select().single();
      if (error) throw error;
      
      // Если это родитель и указан email ребенка, создаем связь
      if (userData.role === 'parent' && userData.childEmail) {
        await this.linkParentToChild(data.id, userData.childEmail);
      }
      
      return data;
    } catch (e) {
      console.error('registerUser error:', e);
      throw e;
    }
  },

  async linkParentToChild(parentId, childEmail) {
    try {
      const { data: child, error: childError } = await supabase
        .from('users')
        .select('id')
        .eq('email', childEmail)
        .eq('role', 'student')
        .single();
      
      if (childError || !child) throw new Error('Ученик с таким email не найден');
      
      const { error: linkError } = await supabase
        .from('parent_student_links')
        .insert([{ parent_id: parentId, student_id: child.id }]);
      
      if (linkError) throw linkError;
      return true;
    } catch (e) {
      console.error('linkParentToChild error:', e);
      throw e;
    }
  },

  async getLinkedChildren(parentId) {
    try {
      const { data, error } = await supabase
        .from('parent_student_links')
        .select('student:users!student_id(*, classes(name))')
        .eq('parent_id', parentId);
      
      if (error) throw error;
      return data.map(d => d.student);
    } catch (e) {
      console.error('getLinkedChildren error:', e);
      return [];
    }
  },

  // =============================================
  // ACHIEVEMENTS (Cloud Sync)
  // =============================================
  async getAchievements(userId) {
    try {
      const { data, error } = await supabase
        .from('achievements')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    } catch (e) {
      console.error('getAchievements error:', e);
      return [];
    }
  },

  async addAchievement(ach) {
    try {
      const { data, error } = await supabase
        .from('achievements')
        .insert([{
          user_id: ach.userId,
          title: ach.title,
          category: ach.category,
          level: ach.level,
          year: ach.year,
          student_class: ach.studentClass,
          place: ach.place,
          skills: ach.skills,
          image_url: ach.url,
          image_data: ach.image // fallback Base64
        }])
        .select()
        .single();
      if (error) throw error;
      return data;
    } catch (e) {
      console.error('addAchievement error:', e);
      throw e;
    }
  },

  async deleteAchievement(id) {
    try {
      const { error } = await supabase.from('achievements').delete().eq('id', id);
      if (error) throw error;
      return true;
    } catch (e) {
      console.error('deleteAchievement error:', e);
      return false;
    }
  },

  // =============================================
  // HOMEWORK & ASSIGNMENTS (Updated for Storage)
  // =============================================
  async submitHomework(hwData) {
    try {
      let fileUrl = null;
      if (hwData.file && hwData.file instanceof File) {
        const path = `hw/${hwData.studentId}/${Date.now()}_${hwData.file.name}`;
        fileUrl = await this.uploadFile('homework', path, hwData.file);
      }

      const payload = {
        student_id: hwData.studentId,
        teacher_id: hwData.teacherId,
        subject: hwData.subject,
        topic: hwData.topic,
        scale: hwData.scale,
        status: 'Новое'
      };

      if (fileUrl) {
        payload.file_url = fileUrl;
        payload.image_data = null; // Не храним гигантский Base64 в БД, если сохранили файл
      } else {
        payload.image_data = hwData.image; // Иначе fallback на Base64
      }

      const { data, error } = await supabase.from('homework_submissions').insert([payload]).select().single();
      
      if (error) throw error;
      return data;
    } catch (e) {
      console.error('submitHomework error:', e);
      throw e;
    }
  },

  async distributeHomework(assignmentData) {
    try {
      let fileUrl = null;
      if (assignmentData.file && assignmentData.file instanceof File) {
        const path = `tasks/${assignmentData.teacherId}/${Date.now()}_${assignmentData.file.name}`;
        fileUrl = await this.uploadFile('assignments', path, assignmentData.file);
      }

      const payload = {
          teacher_id: assignmentData.teacherId,
          teacher_name: assignmentData.teacherName,
          class_id: assignmentData.classId,
          subject: assignmentData.subject,
          topic: assignmentData.topic,
          content: assignmentData.content,
          deadline: assignmentData.deadline,
          file_mime: assignmentData.fileMime
      };

      if (fileUrl) {
          payload.file_url = fileUrl;
          payload.file_data = null; // Очищаем гигантский Base64 из базы, если файл успешно загружен в Storage
      } else {
          payload.file_data = assignmentData.fileData; // Обратная совместимость или фолбэк
      }

      const { data: assignment, error: assignmentError } = await supabase
        .from('teacher_assignments')
        .insert([payload])
        .select()
        .single();
      
      if (assignmentError) throw assignmentError;

      const students = await this.getStudentsByClass(assignmentData.classId);

      if (students && students.length > 0) {
        const statusesToInsert = students.map(student => ({
          assignment_id: assignment.id,
          student_id: student.id,
          status: 'assigned'
        }));
        const { error: insertTaskStatusError } = await supabase.from('student_task_status').insert(statusesToInsert);
        if (insertTaskStatusError) throw insertTaskStatusError;
      }

      return { assignment, studentsCount: students ? students.length : 0 };
    } catch (e) {
      console.error('distributeHomework error:', e);
      throw e;
    }
  },

  // =============================================
  // PARENT DASHBOARD DATA
  // =============================================
  async getChildHomework(studentId) {
    return this.getStudentHomeworkHistory(studentId);
  },

  async getChildAchievements(studentId) {
    return this.getAchievements(studentId);
  },

  // =============================================
  // REST OF METHODS (Unchanged/Refactored)
  // =============================================
  async getClasses() {
    try {
      const { data, error } = await supabase.from('classes').select('*').order('name');
      if (error) throw error;
      return data;
    } catch (e) { return []; }
  },

  async loginUser(email, password) {
    try {
      const { data, error } = await supabase
        .from('users')
        .select(`*, classes(name)`)
        .eq('email', email)
        .eq('password', password)
        .single();
      if (error) throw error;
      return { ...data, class: data.classes ? data.classes.name : null };
    } catch (e) { throw e; }
  },

  async getStudentsByClass(classId) {
    try {
      const { data, error } = await supabase.from('users').select('*').eq('role', 'student').eq('class_id', classId);
      if (error) throw error;
      return data;
    } catch (e) { return []; }
  },

  async getTeachers() {
    try {
      const { data, error } = await supabase.from('users').select('*').eq('role', 'teacher');
      if (error) throw error;
      return data;
    } catch (e) { return []; }
  },

  async getTeacherAssignments(teacherId) {
    try {
      const { data, error } = await supabase
        .from('teacher_assignments')
        .select('*')
        .eq('teacher_id', teacherId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    } catch (e) { return []; }
  },

  async getStudentTasks(studentId) {
    try {
      const { data, error } = await supabase
        .from('student_task_status')
        .select(`id, status, assigned_at, assignment:teacher_assignments(*)`)
        .eq('student_id', studentId)
        .eq('status', 'assigned');
      if (error) throw error;
      return data.map(item => ({
        id: item.id,
        masterId: item.assignment.id,
        master: item.assignment,
        status: item.status,
        dateAssigned: item.assigned_at
      }));
    } catch (e) { return []; }
  },

  async getStudentHomeworkHistory(studentId) {
    try {
      const { data, error } = await supabase
        .from('homework_submissions')
        .select('*')
        .eq('student_id', studentId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data.map(val => ({ ...val, image: val.file_url || val.image_data, date: new Date(val.created_at).getTime() }));
    } catch (e) { return []; }
  },

  async getTeacherSubmissions(teacherId) {
    try {
      const { data, error } = await supabase
        .from('homework_submissions')
        .select('*, student:users!student_id(name, classes(name))')
        .eq('teacher_id', teacherId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data.map(val => ({
        ...val,
        image: val.file_url || val.image_data,
        date: new Date(val.created_at).getTime(),
        studentName: val.student?.name,
        studentClass: val.student?.classes?.name
      }));
    } catch (e) { return []; }
  },

  async saveTeacherGrading(submissionId, updateData) {
    try {
      const { data, error } = await supabase
        .from('homework_submissions')
        .update({
          score: updateData.score,
          comment: updateData.comment,
          verdict: updateData.verdict,
          status: updateData.status,
          checked_by_teacher: updateData.checkedByTeacher
        })
        .eq('id', submissionId);
      if (error) throw error;
      return true;
    } catch (e) { throw e; }
  },
  
  async markHwAsSeen(submissionId) {
    try {
      await supabase.from('homework_submissions').update({ seen_by_student: true }).eq('id', submissionId);
      return true;
    } catch (e) { return false; }
  },

  async updateUserCoins(userId, amount) {
    try {
      const { data: user } = await supabase.from('users').select('coins').eq('id', userId).single();
      const newCoins = (user.coins || 0) + amount;
      const { data } = await supabase.from('users').update({ coins: newCoins }).eq('id', userId).select().single();
      return data;
    } catch (e) { return null; }
  },

  async getClassDebtors(classId, assignmentId) {
    try {
      const { data } = await supabase.from('student_task_status').select(`student:users!student_id(id, name)`).eq('status', 'assigned').eq('assignment_id', assignmentId);
      return data.map(item => item.student);
    } catch (e) { return []; }
  },

  async updateHomeworkVerdict(id, verdictData) {
    try {
      const updatePayload = {
        verdict: verdictData.verdict,
        comment: verdictData.comment,
        score: verdictData.score,
        ai_analyzed: verdictData.ai_analyzed !== undefined ? verdictData.ai_analyzed : true
      };
      
      if (verdictData.status) updatePayload.status = verdictData.status;
      if (verdictData.appealed !== undefined) updatePayload.appealed = verdictData.appealed;
      if (verdictData.checked_by_teacher !== undefined) updatePayload.checked_by_teacher = verdictData.checked_by_teacher;

      const { error } = await supabase.from('homework_submissions').update(updatePayload).eq('id', id);
      if (error) throw error;
      return true;
    } catch (e) {
      console.error('updateHomeworkVerdict error:', e);
      return false;
    }
  },

  async updateTaskStatus(taskId, status) {
    try {
      await supabase.from('student_task_status').update({ status: status }).eq('id', taskId);
      return true;
    } catch (e) { return false; }
  }
};
