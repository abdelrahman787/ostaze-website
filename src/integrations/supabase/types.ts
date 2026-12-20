export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      admin_audit_events: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          details: Json
          id: string
          target_user_id: string | null
        }
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          details?: Json
          id?: string
          target_user_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          details?: Json
          id?: string
          target_user_id?: string | null
        }
        Relationships: []
      }
      admin_recovery_codes: {
        Row: {
          code_hash: string
          created_at: string
          id: string
          used_at: string | null
          user_id: string
        }
        Insert: {
          code_hash: string
          created_at?: string
          id?: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          code_hash?: string
          created_at?: string
          id?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      ai_chat_conversations: {
        Row: {
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_chat_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          role: string
        }
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          role: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cancelled_by_role: string | null
          created_at: string
          id: string
          lecture_id: string | null
          legacy_demo: boolean
          notes: string | null
          reject_reason: string | null
          scheduled_date: string
          scheduled_time: string
          status: Database["public"]["Enums"]["booking_status"]
          student_id: string
          subject: string | null
          teacher_id: string
          updated_at: string
        }
        Insert: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_by_role?: string | null
          created_at?: string
          id?: string
          lecture_id?: string | null
          legacy_demo?: boolean
          notes?: string | null
          reject_reason?: string | null
          scheduled_date: string
          scheduled_time: string
          status?: Database["public"]["Enums"]["booking_status"]
          student_id: string
          subject?: string | null
          teacher_id: string
          updated_at?: string
        }
        Update: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_by_role?: string | null
          created_at?: string
          id?: string
          lecture_id?: string | null
          legacy_demo?: boolean
          notes?: string | null
          reject_reason?: string | null
          scheduled_date?: string
          scheduled_time?: string
          status?: Database["public"]["Enums"]["booking_status"]
          student_id?: string
          subject?: string | null
          teacher_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookings_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      cancellation_requests: {
        Row: {
          created_at: string
          hours_before_start: number | null
          id: string
          kind: string
          reason: string
          refund_eligibility: string | null
          requester_id: string
          requester_role: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          target_id: string
          target_type: string
        }
        Insert: {
          created_at?: string
          hours_before_start?: number | null
          id?: string
          kind: string
          reason: string
          refund_eligibility?: string | null
          requester_id: string
          requester_role: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          target_id: string
          target_type: string
        }
        Update: {
          created_at?: string
          hours_before_start?: number | null
          id?: string
          kind?: string
          reason?: string
          refund_eligibility?: string | null
          requester_id?: string
          requester_role?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          audio_url: string | null
          content: string
          created_at: string
          id: string
          lecture_id: string
          sender_id: string
        }
        Insert: {
          audio_url?: string | null
          content: string
          created_at?: string
          id?: string
          lecture_id: string
          sender_id: string
        }
        Update: {
          audio_url?: string | null
          content?: string
          created_at?: string
          id?: string
          lecture_id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_messages: {
        Row: {
          created_at: string
          email: string
          id: string
          lang: string | null
          message: string
          name: string
          status: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          lang?: string | null
          message: string
          name: string
          status?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          lang?: string | null
          message?: string
          name?: string
          status?: string
        }
        Relationships: []
      }
      course_enrollments: {
        Row: {
          amount_paid: number | null
          course_id: string
          created_at: string
          enrolled_at: string
          id: string
          payment_id: string | null
          payment_provider: string | null
          status: Database["public"]["Enums"]["enrollment_status"]
          student_id: string
        }
        Insert: {
          amount_paid?: number | null
          course_id: string
          created_at?: string
          enrolled_at?: string
          id?: string
          payment_id?: string | null
          payment_provider?: string | null
          status?: Database["public"]["Enums"]["enrollment_status"]
          student_id: string
        }
        Update: {
          amount_paid?: number | null
          course_id?: string
          created_at?: string
          enrolled_at?: string
          id?: string
          payment_id?: string | null
          payment_provider?: string | null
          status?: Database["public"]["Enums"]["enrollment_status"]
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_enrollments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_lessons: {
        Row: {
          course_id: string
          created_at: string
          description: string | null
          duration_minutes: number | null
          id: string
          is_free_preview: boolean
          order_index: number
          title: string
          title_en: string | null
          updated_at: string
          video_url: string | null
        }
        Insert: {
          course_id: string
          created_at?: string
          description?: string | null
          duration_minutes?: number | null
          id?: string
          is_free_preview?: boolean
          order_index?: number
          title: string
          title_en?: string | null
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          course_id?: string
          created_at?: string
          description?: string | null
          duration_minutes?: number | null
          id?: string
          is_free_preview?: boolean
          order_index?: number
          title?: string
          title_en?: string | null
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "course_lessons_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_live_sessions: {
        Row: {
          course_id: string
          created_at: string
          duration_minutes: number | null
          id: string
          is_completed: boolean
          scheduled_date: string
          scheduled_time: string
          title: string
          title_en: string | null
          zoom_url: string | null
        }
        Insert: {
          course_id: string
          created_at?: string
          duration_minutes?: number | null
          id?: string
          is_completed?: boolean
          scheduled_date: string
          scheduled_time: string
          title: string
          title_en?: string | null
          zoom_url?: string | null
        }
        Update: {
          course_id?: string
          created_at?: string
          duration_minutes?: number | null
          id?: string
          is_completed?: boolean
          scheduled_date?: string
          scheduled_time?: string
          title?: string
          title_en?: string | null
          zoom_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "course_live_sessions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          category: string | null
          category_en: string | null
          course_type: Database["public"]["Enums"]["course_type"]
          cover_image_url: string | null
          created_at: string
          description: string
          description_en: string | null
          enrollment_count: number
          id: string
          instructor_id: string | null
          instructor_name: string | null
          instructor_name_en: string | null
          is_published: boolean
          language: string | null
          level: string | null
          price: number
          short_description: string | null
          short_description_en: string | null
          title: string
          title_en: string | null
          total_hours: number | null
          updated_at: string
        }
        Insert: {
          category?: string | null
          category_en?: string | null
          course_type?: Database["public"]["Enums"]["course_type"]
          cover_image_url?: string | null
          created_at?: string
          description: string
          description_en?: string | null
          enrollment_count?: number
          id?: string
          instructor_id?: string | null
          instructor_name?: string | null
          instructor_name_en?: string | null
          is_published?: boolean
          language?: string | null
          level?: string | null
          price?: number
          short_description?: string | null
          short_description_en?: string | null
          title: string
          title_en?: string | null
          total_hours?: number | null
          updated_at?: string
        }
        Update: {
          category?: string | null
          category_en?: string | null
          course_type?: Database["public"]["Enums"]["course_type"]
          cover_image_url?: string | null
          created_at?: string
          description?: string
          description_en?: string | null
          enrollment_count?: number
          id?: string
          instructor_id?: string | null
          instructor_name?: string | null
          instructor_name_en?: string | null
          is_published?: boolean
          language?: string | null
          level?: string | null
          price?: number
          short_description?: string | null
          short_description_en?: string | null
          title?: string
          title_en?: string | null
          total_hours?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      igcse_courses: {
        Row: {
          board: string
          created_at: string
          id: string
          is_published: boolean
          price_egp: number
          sort_order: number
          start_date: string | null
          subject_id: string
          teacher_id: string | null
          title: string
          title_ar: string | null
          topics: string[]
          updated_at: string
        }
        Insert: {
          board?: string
          created_at?: string
          id: string
          is_published?: boolean
          price_egp?: number
          sort_order?: number
          start_date?: string | null
          subject_id: string
          teacher_id?: string | null
          title: string
          title_ar?: string | null
          topics?: string[]
          updated_at?: string
        }
        Update: {
          board?: string
          created_at?: string
          id?: string
          is_published?: boolean
          price_egp?: number
          sort_order?: number
          start_date?: string | null
          subject_id?: string
          teacher_id?: string | null
          title?: string
          title_ar?: string | null
          topics?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "igcse_courses_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "igcse_subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      igcse_enrollments: {
        Row: {
          created_at: string
          customer_name: string | null
          customer_phone: string | null
          id: string
          igcse_course_id: string
          payment_id: string
          status: string
          student_id: string | null
        }
        Insert: {
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          id?: string
          igcse_course_id: string
          payment_id: string
          status?: string
          student_id?: string | null
        }
        Update: {
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          id?: string
          igcse_course_id?: string
          payment_id?: string
          status?: string
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "igcse_enrollments_igcse_course_id_fkey"
            columns: ["igcse_course_id"]
            isOneToOne: false
            referencedRelation: "igcse_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "igcse_enrollments_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: true
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      igcse_subjects: {
        Row: {
          created_at: string
          id: string
          name_ar: string
          name_en: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          id?: string
          name_ar: string
          name_en: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          name_ar?: string
          name_en?: string
          sort_order?: number
        }
        Relationships: []
      }
      internal_secrets: {
        Row: {
          created_at: string
          name: string
          value: string
        }
        Insert: {
          created_at?: string
          name: string
          value: string
        }
        Update: {
          created_at?: string
          name?: string
          value?: string
        }
        Relationships: []
      }
      lecture_recordings: {
        Row: {
          id: string
          session_request_id: string | null
          zoom_session_id: string | null
          zoom_meeting_id: number
          zoom_meeting_uuid: string
          zoom_recording_id: string
          download_url: string
          title: string
          recorded_at: string | null
          file_size: number | null
          status: string
          drive_file_id: string | null
          drive_url: string | null
          upload_session_url: string | null
          uploaded_bytes: number
          attempts: number
          last_error: string | null
          notified_at: string | null
          zoom_trashed_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          session_request_id?: string | null
          zoom_session_id?: string | null
          zoom_meeting_id: number
          zoom_meeting_uuid: string
          zoom_recording_id: string
          download_url: string
          title: string
          recorded_at?: string | null
          file_size?: number | null
          status?: string
          drive_file_id?: string | null
          drive_url?: string | null
          upload_session_url?: string | null
          uploaded_bytes?: number
          attempts?: number
          last_error?: string | null
          notified_at?: string | null
          zoom_trashed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          session_request_id?: string | null
          zoom_session_id?: string | null
          zoom_meeting_id?: number
          zoom_meeting_uuid?: string
          zoom_recording_id?: string
          download_url?: string
          title?: string
          recorded_at?: string | null
          file_size?: number | null
          status?: string
          drive_file_id?: string | null
          drive_url?: string | null
          upload_session_url?: string | null
          uploaded_bytes?: number
          attempts?: number
          last_error?: string | null
          notified_at?: string | null
          zoom_trashed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      lecture_leads: {
        Row: {
          created_at: string
          device_hash: string | null
          email: string
          full_name: string
          id: string
          lecture_id: string | null
          lecture_title: string | null
          phone: string
          result: string
          share_id: string | null
          share_label: string | null
        }
        Insert: {
          created_at?: string
          device_hash?: string | null
          email: string
          full_name: string
          id?: string
          lecture_id?: string | null
          lecture_title?: string | null
          phone: string
          result: string
          share_id?: string | null
          share_label?: string | null
        }
        Update: {
          created_at?: string
          device_hash?: string | null
          email?: string
          full_name?: string
          id?: string
          lecture_id?: string | null
          lecture_title?: string | null
          phone?: string
          result?: string
          share_id?: string | null
          share_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lecture_leads_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "shared_lectures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lecture_leads_share_id_fkey"
            columns: ["share_id"]
            isOneToOne: false
            referencedRelation: "lecture_shares"
            referencedColumns: ["id"]
          },
        ]
      }
      lecture_shares: {
        Row: {
          bound_at: string | null
          bound_device_hash: string | null
          code: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          label: string | null
          lecture_id: string
          single_use: boolean
          slug: string
        }
        Insert: {
          bound_at?: string | null
          bound_device_hash?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          label?: string | null
          lecture_id: string
          single_use?: boolean
          slug: string
        }
        Update: {
          bound_at?: string | null
          bound_device_hash?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          label?: string | null
          lecture_id?: string
          single_use?: boolean
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "lecture_shares_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "shared_lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      lectures: {
        Row: {
          bunny_video_id: string | null
          created_at: string
          id: string
          legacy_demo: boolean
          pdf_url: string | null
          student_id: string
          subject: string | null
          teacher_id: string
          title: string
          updated_at: string
          video_url: string | null
          zoom_url: string | null
        }
        Insert: {
          bunny_video_id?: string | null
          created_at?: string
          id?: string
          legacy_demo?: boolean
          pdf_url?: string | null
          student_id: string
          subject?: string | null
          teacher_id: string
          title: string
          updated_at?: string
          video_url?: string | null
          zoom_url?: string | null
        }
        Update: {
          bunny_video_id?: string | null
          created_at?: string
          id?: string
          legacy_demo?: boolean
          pdf_url?: string | null
          student_id?: string
          subject?: string | null
          teacher_id?: string
          title?: string
          updated_at?: string
          video_url?: string | null
          zoom_url?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          is_read: boolean
          lecture_id: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          lecture_id?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          lecture_id?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_lecture_id_fkey"
            columns: ["lecture_id"]
            isOneToOne: false
            referencedRelation: "lectures"
            referencedColumns: ["id"]
          },
        ]
      }
      owner_accounts: {
        Row: {
          created_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          course_id: string | null
          created_by: string | null
          currency: string
          customer_name: string | null
          customer_phone: string | null
          environment: string
          expires_at: string | null
          id: string
          igcse_course_id: string | null
          item_description: string | null
          last_event: Json | null
          method: string | null
          note: string | null
          paid_at: string | null
          payment_url: string | null
          provider: string
          provider_order_id: string | null
          provider_session_id: string | null
          purpose: string
          quantity: number
          session_request_id: string | null
          status: string
          student_id: string | null
          transaction_id: string | null
          updated_at: string
        }
        Insert: {
          amount: number
          created_at?: string
          course_id?: string | null
          created_by?: string | null
          currency: string
          customer_name?: string | null
          customer_phone?: string | null
          environment: string
          expires_at?: string | null
          id?: string
          igcse_course_id?: string | null
          item_description?: string | null
          last_event?: Json | null
          method?: string | null
          note?: string | null
          paid_at?: string | null
          payment_url?: string | null
          provider?: string
          provider_order_id?: string | null
          provider_session_id?: string | null
          purpose?: string
          quantity?: number
          session_request_id?: string | null
          status?: string
          student_id?: string | null
          transaction_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          course_id?: string | null
          created_by?: string | null
          currency?: string
          customer_name?: string | null
          customer_phone?: string | null
          environment?: string
          expires_at?: string | null
          id?: string
          igcse_course_id?: string | null
          item_description?: string | null
          last_event?: Json | null
          method?: string | null
          note?: string | null
          paid_at?: string | null
          payment_url?: string | null
          provider?: string
          provider_order_id?: string | null
          provider_session_id?: string | null
          purpose?: string
          quantity?: number
          session_request_id?: string | null
          status?: string
          student_id?: string | null
          transaction_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_igcse_course_id_fkey"
            columns: ["igcse_course_id"]
            isOneToOne: false
            referencedRelation: "igcse_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_session_request_id_fkey"
            columns: ["session_request_id"]
            isOneToOne: false
            referencedRelation: "session_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_type: string | null
          avatar_url: string | null
          bio: string | null
          bio_en: string | null
          country: string | null
          created_at: string
          full_name: string | null
          full_name_en: string | null
          id: string
          legacy_demo: boolean
          onboarding_completed: boolean
          phone: string | null
          timezone: string | null
          updated_at: string
          user_id: string
          welcome_whatsapp_sent_at: string | null
        }
        Insert: {
          account_type?: string | null
          avatar_url?: string | null
          bio?: string | null
          bio_en?: string | null
          country?: string | null
          created_at?: string
          full_name?: string | null
          full_name_en?: string | null
          id?: string
          legacy_demo?: boolean
          onboarding_completed?: boolean
          phone?: string | null
          timezone?: string | null
          updated_at?: string
          user_id: string
          welcome_whatsapp_sent_at?: string | null
        }
        Update: {
          account_type?: string | null
          avatar_url?: string | null
          bio?: string | null
          bio_en?: string | null
          country?: string | null
          created_at?: string
          full_name?: string | null
          full_name_en?: string | null
          id?: string
          legacy_demo?: boolean
          onboarding_completed?: boolean
          phone?: string | null
          timezone?: string | null
          updated_at?: string
          user_id?: string
          welcome_whatsapp_sent_at?: string | null
        }
        Relationships: []
      }
      rate_limit_events: {
        Row: {
          bucket: string
          created_at: string
          id: number
          subject: string
        }
        Insert: {
          bucket: string
          created_at?: string
          id?: never
          subject: string
        }
        Update: {
          bucket?: string
          created_at?: string
          id?: never
          subject?: string
        }
        Relationships: []
      }
      refund_records: {
        Row: {
          admin_id: string
          amount: number
          created_at: string
          currency: string
          id: string
          internal_note: string | null
          provider_reference: string
          refunded_at: string
          target_id: string
          target_type: string
        }
        Insert: {
          admin_id: string
          amount: number
          created_at?: string
          currency: string
          id?: string
          internal_note?: string | null
          provider_reference: string
          refunded_at: string
          target_id: string
          target_type: string
        }
        Update: {
          admin_id?: string
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          internal_note?: string | null
          provider_reference?: string
          refunded_at?: string
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      session_requests: {
        Row: {
          assigned_by: string | null
          auto_confirm: boolean
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cancelled_by_role: string | null
          created_at: string
          credit_id: string | null
          id: string
          legacy_demo: boolean
          notes: string | null
          payment_state: string
          preferred_date: string | null
          preferred_time: string | null
          refund_status: string | null
          reject_reason: string | null
          status: string
          student_id: string
          subject: string | null
          teacher_id: string | null
          updated_at: string
          whatsapp_reminder_1h_sent_at: string | null
          whatsapp_start_sent_at: string | null
          host_link_sent_at: string | null
          host_link_alert_sent_at: string | null
          zoom_url: string | null
          zoom_meeting_id: number | null
        }
        Insert: {
          assigned_by?: string | null
          auto_confirm?: boolean
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_by_role?: string | null
          created_at?: string
          credit_id?: string | null
          id?: string
          legacy_demo?: boolean
          notes?: string | null
          payment_state?: string
          preferred_date?: string | null
          preferred_time?: string | null
          refund_status?: string | null
          reject_reason?: string | null
          status?: string
          student_id: string
          subject?: string | null
          teacher_id?: string | null
          updated_at?: string
          whatsapp_reminder_1h_sent_at?: string | null
          whatsapp_start_sent_at?: string | null
          host_link_sent_at?: string | null
          host_link_alert_sent_at?: string | null
          zoom_url?: string | null
          zoom_meeting_id?: number | null
        }
        Update: {
          assigned_by?: string | null
          auto_confirm?: boolean
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_by_role?: string | null
          created_at?: string
          credit_id?: string | null
          id?: string
          legacy_demo?: boolean
          notes?: string | null
          payment_state?: string
          preferred_date?: string | null
          preferred_time?: string | null
          refund_status?: string | null
          reject_reason?: string | null
          status?: string
          student_id?: string
          subject?: string | null
          teacher_id?: string | null
          updated_at?: string
          whatsapp_reminder_1h_sent_at?: string | null
          whatsapp_start_sent_at?: string | null
          host_link_sent_at?: string | null
          host_link_alert_sent_at?: string | null
          zoom_url?: string | null
          zoom_meeting_id?: number | null
        }
        Relationships: []
      }
      zoom_sessions: {
        Row: {
          created_at: string
          created_by: string
          duration_minutes: number
          id: string
          join_url: string
          note: string | null
          reminder_1h_sent_at: string | null
          start_sent_at: string | null
          host_link_sent_at: string | null
          host_link_alert_sent_at: string | null
          starts_at: string
          student_phone: string | null
          title: string
          tutor_phone: string | null
          zoom_meeting_id: number
        }
        Insert: {
          created_at?: string
          created_by: string
          duration_minutes?: number
          id?: string
          join_url: string
          note?: string | null
          reminder_1h_sent_at?: string | null
          start_sent_at?: string | null
          host_link_sent_at?: string | null
          host_link_alert_sent_at?: string | null
          starts_at: string
          student_phone?: string | null
          title: string
          tutor_phone?: string | null
          zoom_meeting_id: number
        }
        Update: {
          created_at?: string
          created_by?: string
          duration_minutes?: number
          id?: string
          join_url?: string
          note?: string | null
          reminder_1h_sent_at?: string | null
          start_sent_at?: string | null
          host_link_sent_at?: string | null
          host_link_alert_sent_at?: string | null
          starts_at?: string
          student_phone?: string | null
          title?: string
          tutor_phone?: string | null
          zoom_meeting_id?: number
        }
        Relationships: []
      }
      session_credits: {
        Row: {
          created_at: string
          id: string
          payment_id: string
          student_id: string
          total: number
          used: number
        }
        Insert: {
          created_at?: string
          id?: string
          payment_id: string
          student_id: string
          total: number
          used?: number
        }
        Update: {
          created_at?: string
          id?: string
          payment_id?: string
          student_id?: string
          total?: number
          used?: number
        }
        Relationships: []
      }
      shared_lectures: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          title: string
          video_url: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          title: string
          video_url: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          title?: string
          video_url?: string
        }
        Relationships: [
        ]
      }
      teacher_availability: {
        Row: {
          created_at: string
          day_of_week: number
          end_time: string
          id: string
          is_active: boolean
          start_time: string
          teacher_id: string
        }
        Insert: {
          created_at?: string
          day_of_week: number
          end_time: string
          id?: string
          is_active?: boolean
          start_time: string
          teacher_id: string
        }
        Update: {
          created_at?: string
          day_of_week?: number
          end_time?: string
          id?: string
          is_active?: boolean
          start_time?: string
          teacher_id?: string
        }
        Relationships: []
      }
      teacher_bank_accounts: {
        Row: {
          account_holder: string
          account_number: string | null
          balance: number
          bank_name: string
          country: string | null
          created_at: string
          iban: string | null
          id: string
          swift: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          account_holder: string
          account_number?: string | null
          balance?: number
          bank_name: string
          country?: string | null
          created_at?: string
          iban?: string | null
          id?: string
          swift?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          account_holder?: string
          account_number?: string | null
          balance?: number
          bank_name?: string
          country?: string | null
          created_at?: string
          iban?: string | null
          id?: string
          swift?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      teacher_profiles: {
        Row: {
          created_at: string
          id: string
          major: string | null
          major_en: string | null
          price: number | null
          subjects: string[] | null
          subjects_en: string[] | null
          university: string | null
          university_en: string | null
          updated_at: string
          user_id: string
          verified: boolean | null
        }
        Insert: {
          created_at?: string
          id?: string
          major?: string | null
          major_en?: string | null
          price?: number | null
          subjects?: string[] | null
          subjects_en?: string[] | null
          university?: string | null
          university_en?: string | null
          updated_at?: string
          user_id: string
          verified?: boolean | null
        }
        Update: {
          created_at?: string
          id?: string
          major?: string | null
          major_en?: string | null
          price?: number | null
          subjects?: string[] | null
          subjects_en?: string[] | null
          university?: string | null
          university_en?: string | null
          updated_at?: string
          user_id?: string
          verified?: boolean | null
        }
        Relationships: []
      }
      teacher_reviews: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          rating: number
          status: string
          student_id: string
          teacher_id: string
        }
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          rating: number
          status?: string
          student_id: string
          teacher_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          rating?: number
          status?: string
          student_id?: string
          teacher_id?: string
        }
        Relationships: []
      }
      teacher_transactions: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          currency: string
          description: string | null
          id: string
          paid_at: string | null
          session_request_id: string | null
          status: string
          teacher_id: string
          type: string
          updated_at: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string | null
          id?: string
          paid_at?: string | null
          session_request_id?: string | null
          status?: string
          teacher_id: string
          type: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string | null
          id?: string
          paid_at?: string | null
          session_request_id?: string | null
          status?: string
          teacher_id?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_transactions_session_request_id_fkey"
            columns: ["session_request_id"]
            isOneToOne: false
            referencedRelation: "session_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      tutor_applications: {
        Row: {
          admin_notes: string | null
          city: string | null
          country: string | null
          courses: string | null
          created_at: string
          cv_file_path: string | null
          cv_link: string | null
          degree: string | null
          demo_file_path: string | null
          demo_link: string | null
          device: string | null
          email: string
          experience: string | null
          full_name: string
          id: string
          lang: string
          microphone: string | null
          nationality: string | null
          phone: string
          photo_file_path: string | null
          quiet_place: string | null
          recorded_before: string | null
          specialization: string | null
          status: string
          teach_lang: string | null
          tools: string[]
          university: string | null
          updated_at: string
          use_photo_as_avatar: boolean | null
        }
        Insert: {
          admin_notes?: string | null
          city?: string | null
          country?: string | null
          courses?: string | null
          created_at?: string
          cv_file_path?: string | null
          cv_link?: string | null
          degree?: string | null
          demo_file_path?: string | null
          demo_link?: string | null
          device?: string | null
          email: string
          experience?: string | null
          full_name: string
          id?: string
          lang?: string
          microphone?: string | null
          nationality?: string | null
          phone: string
          photo_file_path?: string | null
          quiet_place?: string | null
          recorded_before?: string | null
          specialization?: string | null
          status?: string
          teach_lang?: string | null
          tools?: string[]
          university?: string | null
          updated_at?: string
          use_photo_as_avatar?: boolean | null
        }
        Update: {
          admin_notes?: string | null
          city?: string | null
          country?: string | null
          courses?: string | null
          created_at?: string
          cv_file_path?: string | null
          cv_link?: string | null
          degree?: string | null
          demo_file_path?: string | null
          demo_link?: string | null
          device?: string | null
          email?: string
          experience?: string | null
          full_name?: string
          id?: string
          lang?: string
          microphone?: string | null
          nationality?: string | null
          phone?: string
          photo_file_path?: string | null
          quiet_place?: string | null
          recorded_before?: string | null
          specialization?: string | null
          status?: string
          teach_lang?: string | null
          tools?: string[]
          university?: string | null
          updated_at?: string
          use_photo_as_avatar?: boolean | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_cancel_booking: {
        Args: { _booking_id: string; _reason: string }
        Returns: string
      }
      admin_search_students: {
        Args: { _ids?: string[]; _q?: string }
        Returns: {
          email: string | null
          full_name: string | null
          phone: string | null
          user_id: string
        }[]
      }
      book_session_with_credit: {
        Args: {
          _credit_id: string
          _date: string
          _notes: string | null
          _subject: string | null
          _teacher_id: string | null
          _time: string
        }
        Returns: string
      }
      admin_cancel_session_request: {
        Args: {
          _actor: string
          _reason: string
          _refund_decision: string
          _request_id: string
        }
        Returns: string
      }
      admin_record_refund: {
        Args: {
          _amount: number
          _currency: string
          _internal_note: string
          _provider_reference: string
          _refunded_at: string
          _target_id: string
          _target_type: string
        }
        Returns: string
      }
      admin_set_refund_decision: {
        Args: { _decision: string; _reason: string; _request_id: string }
        Returns: string
      }
      get_admin_students: {
        Args: never
        Returns: {
          country: string
          created_at: string
          email: string
          email_verified: boolean
          full_name: string
          full_name_en: string
          last_sign_in_at: string
          onboarding_completed: boolean
          phone: string
          timezone: string
          updated_at: string
          user_id: string
          welcome_whatsapp_sent_at: string
        }[]
      }
      get_automation_cron_status: {
        Args: never
        Returns: {
          active: boolean
          jobname: string
          schedule: string
        }[]
      }
      get_course_live_sessions_enrolled: {
        Args: { _course_id: string }
        Returns: {
          duration_minutes: number
          id: string
          is_completed: boolean
          scheduled_date: string
          scheduled_time: string
          title: string
          title_en: string
          zoom_url: string
        }[]
      }
      get_course_live_sessions_public: {
        Args: { _course_id: string }
        Returns: {
          duration_minutes: number
          id: string
          is_completed: boolean
          scheduled_date: string
          scheduled_time: string
          title: string
          title_en: string
        }[]
      }
      get_public_profile: {
        Args: { _user_id: string }
        Returns: {
          account_type: string
          avatar_url: string
          bio: string
          bio_en: string
          full_name: string
          full_name_en: string
          user_id: string
        }[]
      }
      get_public_profiles: {
        Args: { _user_ids: string[] }
        Returns: {
          account_type: string
          avatar_url: string
          bio: string
          bio_en: string
          full_name: string
          full_name_en: string
          user_id: string
        }[]
      }
      get_public_teacher_availability: {
        Args: { _teacher_id: string }
        Returns: {
          day_of_week: number
          end_time: string
          start_time: string
        }[]
      }
      get_public_teacher_reviews: {
        Args: { _teacher_id: string }
        Returns: {
          comment: string
          created_at: string
          rating: number
        }[]
      }
      get_teacher_finance_summary: {
        Args: { _teacher_id: string }
        Returns: {
          available_balance: number
          pending_amount: number
          total_earned: number
          total_paid_out: number
          transactions_count: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_course_cover_path: { Args: { _name: string }; Returns: boolean }
      is_enrolled_in_course: {
        Args: { _course_id: string; _user_id: string }
        Returns: boolean
      }
      is_owner: { Args: { _user_id: string }; Returns: boolean }
      log_audit: {
        Args: { _action: string; _details: Json; _target: string }
        Returns: undefined
      }
      notify_admins: {
        Args: { _body: string; _title: string; _type: string }
        Returns: undefined
      }
      request_session_change: {
        Args: { _kind: string; _reason: string; _request_id: string }
        Returns: Json
      }
      session_start_at: {
        Args: { _date: string; _student: string; _time: string }
        Returns: string
      }
      student_cancel_booking: { Args: { _booking_id: string }; Returns: string }
      student_cancel_session_request: {
        Args: { _request_id: string }
        Returns: string
      }
      teacher_has_student_relationship: {
        Args: { _student_id: string; _teacher_id: string }
        Returns: boolean
      }
      tutor_decline_assignment: {
        Args: { _reason: string; _request_id: string }
        Returns: string
      }
      user_can_access_chat_audio: { Args: { _name: string }; Returns: boolean }
      user_can_access_lecture_file: {
        Args: { _bucket: string; _name: string }
        Returns: boolean
      }
      user_can_access_realtime_topic: {
        Args: { _topic: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
      booking_status:
        | "pending"
        | "confirmed"
        | "rejected"
        | "cancelled"
        | "completed"
      course_type: "recorded" | "live" | "hybrid"
      enrollment_status: "pending" | "active" | "cancelled" | "refunded"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
      booking_status: [
        "pending",
        "confirmed",
        "rejected",
        "cancelled",
        "completed",
      ],
      course_type: ["recorded", "live", "hybrid"],
      enrollment_status: ["pending", "active", "cancelled", "refunded"],
    },
  },
} as const
