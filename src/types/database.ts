export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      ai_quota_requests: {
        Row: {
          created_at: string
          failure_reason: string | null
          lease_expires_at: string | null
          quiz_id: string | null
          request_id: string
          status: string
          study_log_id: string
          updated_at: string
          usage_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          failure_reason?: string | null
          lease_expires_at?: string | null
          quiz_id?: string | null
          request_id: string
          status: string
          study_log_id: string
          updated_at?: string
          usage_date: string
          user_id: string
        }
        Update: {
          created_at?: string
          failure_reason?: string | null
          lease_expires_at?: string | null
          quiz_id?: string | null
          request_id?: string
          status?: string
          study_log_id?: string
          updated_at?: string
          usage_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'ai_quota_requests_quiz_id_fkey'
            columns: ['quiz_id']
            isOneToOne: false
            referencedRelation: 'quizzes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'ai_quota_requests_study_log_id_user_id_fkey'
            columns: ['study_log_id', 'user_id']
            isOneToOne: false
            referencedRelation: 'study_logs'
            referencedColumns: ['id', 'user_id']
          },
          {
            foreignKeyName: 'ai_quota_requests_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      ai_usage: {
        Row: {
          count: number
          usage_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          usage_date?: string
          user_id: string
        }
        Update: {
          count?: number
          usage_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'ai_usage_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          daily_goal_min: number
          id: string
          nickname: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_goal_min?: number
          id: string
          nickname: string
        }
        Update: {
          created_at?: string
          daily_goal_min?: number
          id?: string
          nickname?: string
        }
        Relationships: []
      }
      quiz_attempts: {
        Row: {
          id: string
          user_id: string
          quiz_id: string
          subject: string
          mode: string
          first_for_quiz: boolean
          attempted_at: string
          duration_seconds: number
          total_questions: number
          correct_count: number
          wrong_count: number
          accuracy: number
          previous_correct_count: number | null
          previous_total_questions: number | null
          request_answers: Json
          results: Json
        }
        ComputedFields: never
        Insert: {
          id: string
          user_id: string
          quiz_id: string
          subject: string
          mode: string
          first_for_quiz: boolean
          attempted_at?: string
          duration_seconds: number
          total_questions: number
          correct_count: number
          accuracy: number
          previous_correct_count?: number | null
          previous_total_questions?: number | null
          request_answers: Json
          results: Json
        }
        Update: Partial<Database['public']['Tables']['quiz_attempts']['Insert']>
        Relationships: [
          {
            foreignKeyName: 'quiz_attempts_quiz_id_user_id_fkey'
            columns: ['quiz_id', 'user_id']
            isOneToOne: false
            referencedRelation: 'quizzes'
            referencedColumns: ['id', 'user_id']
          },
          {
            foreignKeyName: 'quiz_attempts_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      quiz_review_items: {
        Row: {
          quiz_id: string
          question_index: number
          user_id: string
          subject: string
          wrong_count: number
          last_choice_index: number
          correct_streak: number
          stage: number
          due_date: string | null
          completed_at: string | null
          last_wrong_at: string
          last_attempt_at: string
        }
        ComputedFields: never
        Insert: {
          quiz_id: string
          question_index: number
          user_id: string
          subject: string
          wrong_count?: number
          last_choice_index: number
          correct_streak?: number
          stage?: number
          due_date?: string | null
          completed_at?: string | null
          last_wrong_at?: string
          last_attempt_at?: string
        }
        Update: Partial<Database['public']['Tables']['quiz_review_items']['Insert']>
        Relationships: [
          {
            foreignKeyName: 'quiz_review_items_quiz_id_user_id_fkey'
            columns: ['quiz_id', 'user_id']
            isOneToOne: false
            referencedRelation: 'quizzes'
            referencedColumns: ['id', 'user_id']
          },
          {
            foreignKeyName: 'quiz_review_items_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      quizzes: {
        Row: {
          created_at: string
          id: string
          model: string
          questions: NonNullable<Json>
          study_log_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          model: string
          questions: NonNullable<Json>
          study_log_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          model?: string
          questions?: NonNullable<Json>
          study_log_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'quizzes_study_log_id_user_id_fkey'
            columns: ['study_log_id', 'user_id']
            isOneToOne: false
            referencedRelation: 'study_logs'
            referencedColumns: ['id', 'user_id']
          },
          {
            foreignKeyName: 'quizzes_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      room_members: {
        Row: {
          joined_at: string
          role: string
          room_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          joined_at?: string
          role?: string
          room_id: string
          user_id: string
        }
        Update: {
          joined_at?: string
          role?: string
          room_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'room_members_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'room_members_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      room_messages: {
        Row: {
          body: string
          created_at: string
          id: number
          nickname: string
          room_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: never
          nickname: string
          room_id: string
          user_id?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          id?: never
          nickname?: string
          room_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'room_messages_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'room_messages_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      room_timers: {
        Row: {
          break_sec: number
          duration_sec: number
          elapsed_before_sec: number
          focus_sec: number
          phase: string
          room_id: string
          round: number
          started_at: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          break_sec?: number
          duration_sec: number
          elapsed_before_sec?: number
          focus_sec?: number
          phase?: string
          room_id: string
          round?: number
          started_at?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          break_sec?: number
          duration_sec?: number
          elapsed_before_sec?: number
          focus_sec?: number
          phase?: string
          room_id?: string
          round?: number
          started_at?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'room_timers_room_id_fkey'
            columns: ['room_id']
            isOneToOne: true
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'room_timers_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      rooms: {
        Row: {
          created_at: string
          id: string
          invite_code: string
          is_active: boolean
          max_members: number
          name: string
          owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invite_code: string
          is_active?: boolean
          max_members?: number
          name: string
          owner_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          invite_code?: string
          is_active?: boolean
          max_members?: number
          name?: string
          owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'rooms_owner_id_fkey'
            columns: ['owner_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      study_logs: {
        Row: {
          content: string
          created_at: string
          duration_min: number
          id: string
          plan_id: string | null
          room_id: string | null
          subject: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          duration_min: number
          id?: string
          plan_id?: string | null
          room_id?: string | null
          subject: string
          user_id?: string
        }
        Update: {
          content?: string
          created_at?: string
          duration_min?: number
          id?: string
          plan_id?: string | null
          room_id?: string | null
          subject?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'study_logs_plan_owner_fkey'
            columns: ['plan_id', 'user_id']
            isOneToOne: false
            referencedRelation: 'study_plans'
            referencedColumns: ['id', 'user_id']
          },
          {
            foreignKeyName: 'study_logs_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'study_logs_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      study_plans: {
        Row: {
          id: string
          user_id: string
          title: string
          subject: string
          details: string | null
          planned_date: string
          estimated_minutes: number | null
          priority: number
          is_completed: boolean
          completed_at: string | null
          created_at: string
          updated_at: string
          last_request_id: string
        }
        ComputedFields: never
        Insert: {
          id: string
          user_id?: string
          title: string
          subject: string
          details?: string | null
          planned_date: string
          estimated_minutes?: number | null
          priority?: number
          is_completed?: boolean
          completed_at?: string | null
          created_at?: string
          updated_at?: string
          last_request_id: string
        }
        Update: Partial<Database['public']['Tables']['study_plans']['Insert']>
        Relationships: [
          {
            foreignKeyName: 'study_plans_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      study_log_search: {
        Args: {
          p_query?: string
          p_start?: string | null
          p_end?: string | null
          p_subject?: string | null
          p_quiz?: string
          p_plan?: string
          p_sort?: string
          p_cursor_at?: string | null
          p_cursor_minutes?: number | null
          p_cursor_id?: string | null
          p_limit?: number
        }
        Returns: Json
      }
      study_log_subjects: { Args: Record<PropertyKey, never>; Returns: string[] }
      save_study_plan: {
        Args: {
          p_id: string
          p_request_id: string
          p_expected_updated_at: string | null
          p_title: string
          p_subject: string
          p_details: string | null
          p_planned_date: string
          p_estimated_minutes: number | null
          p_priority: number
          p_completed: boolean
        }
        Returns: Database['public']['Tables']['study_plans']['Row']
      }
      delete_study_plan: { Args: { p_id: string; p_expected_updated_at: string }; Returns: boolean }
      study_planner_days: { Args: { p_start: string; p_end: string }; Returns: Json }
      study_plan_item_minutes: {
        Args: { p_ids: string[] }
        Returns: { plan_id: string; minutes: number }[]
      }
      submit_quiz_attempt: {
        Args: {
          p_attempt_id: string
          p_quiz_id: string
          p_mode: string
          p_answers: Json
          p_duration_seconds: number
        }
        Returns: Json
      }
      complete_quiz_review: {
        Args: { p_quiz_id: string; p_question_index: number }
        Returns: boolean
      }
      quiz_review_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      study_analytics: { Args: { p_start: string; p_end: string }; Returns: Json }
      complete_ai_quiz_request: {
        Args: { p_model: string; p_questions: Json; p_request_id: string; p_user_id: string }
        Returns: {
          created_at: string
          questions: Json
          quiz_id: string
          study_log_id: string
          usage_date: string
          used: number
        }[]
      }
      consume_ai_quota: { Args: { p_limit: number; p_user_id: string }; Returns: number }
      create_room: {
        Args: { p_max_members?: number; p_name: string }
        Returns: {
          created_at: string
          id: string
          invite_code: string
          is_active: boolean
          max_members: number
          name: string
          owner_id: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'rooms'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      get_my_ai_usage: {
        Args: Record<PropertyKey, never>
        Returns: {
          usage_date: string
          used: number
        }[]
      }
      inspect_ai_quota_recovery: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_reservations: number
          expired_reservations: number
          oldest_expired_at: string
          refunded_requests: number
        }[]
      }
      join_room_by_code: { Args: { p_code: string }; Returns: string }
      reclaim_expired_ai_quota: { Args: { p_limit?: number }; Returns: number }
      refund_ai_quota: { Args: { p_usage_date?: string; p_user_id: string }; Returns: number }
      refund_ai_quota_request: {
        Args: { p_reason?: string; p_request_id: string; p_user_id: string }
        Returns: {
          already_refunded: boolean
          refunded: boolean
          refunded_date_used: number
          today_used: number
          usage_date: string
        }[]
      }
      regenerate_invite_code: { Args: { p_room_id: string }; Returns: string }
      renew_ai_quota_lease: { Args: { p_request_id: string; p_user_id: string }; Returns: boolean }
      reserve_ai_quota: {
        Args: { p_limit: number; p_request_id: string; p_study_log_id: string; p_user_id: string }
        Returns: {
          outcome: string
          quiz_id: string
          usage_date: string
          used: number
        }[]
      }
      send_room_message: {
        Args: { p_body: string; p_room_id: string }
        Returns: {
          body: string
          created_at: string
          id: number
          nickname: string
          room_id: string
          user_id: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'room_messages'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      server_now: { Args: Record<PropertyKey, never>; Returns: string }
      timer_configure: {
        Args: { p_break_min: number; p_focus_min: number; p_room_id: string }
        Returns: {
          break_sec: number
          duration_sec: number
          elapsed_before_sec: number
          focus_sec: number
          phase: string
          room_id: string
          round: number
          started_at: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'room_timers'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      timer_pause: {
        Args: { p_room_id: string }
        Returns: {
          break_sec: number
          duration_sec: number
          elapsed_before_sec: number
          focus_sec: number
          phase: string
          room_id: string
          round: number
          started_at: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'room_timers'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      timer_reset: {
        Args: { p_room_id: string }
        Returns: {
          break_sec: number
          duration_sec: number
          elapsed_before_sec: number
          focus_sec: number
          phase: string
          room_id: string
          round: number
          started_at: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'room_timers'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      timer_set_phase: {
        Args: { p_phase: string; p_room_id: string }
        Returns: {
          break_sec: number
          duration_sec: number
          elapsed_before_sec: number
          focus_sec: number
          phase: string
          room_id: string
          round: number
          started_at: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'room_timers'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      timer_start: {
        Args: { p_room_id: string }
        Returns: {
          break_sec: number
          duration_sec: number
          elapsed_before_sec: number
          focus_sec: number
          phase: string
          room_id: string
          round: number
          started_at: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: '*'
          to: 'room_timers'
          isOneToOne: true
          isSetofReturn: false
        }
      }
      today_study_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          count: number
          minutes: number
        }[]
      }
      transfer_ownership: {
        Args: { p_new_owner_id: string; p_room_id: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
